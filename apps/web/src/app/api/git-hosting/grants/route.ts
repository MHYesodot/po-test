import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getInternalApiKey() {
  return process.env.GH_AUTH_INTERNAL_API_KEY ?? null;
}

const roleSchema = z.enum(["OWNER", "ADMIN", "MAINTAINER", "WRITE", "READ"]);

const ensureOwnerBodySchema = z.object({
  repoId: z.string().min(1),
  role: roleSchema.default("OWNER"),
});

const upsertBodySchema = z.object({
  repoId: z.string().min(1),
  userHandle: z.string().min(1).max(50),
  role: roleSchema.default("READ"),
});

const upsertByUserIdBodySchema = z.object({
  repoId: z.string().min(1),
  userId: z.string().min(1),
  role: roleSchema.default("READ"),
});

const listQuerySchema = z.object({
  repoId: z.string().min(1),
});

const deleteQuerySchema = z.object({
  repoId: z.string().min(1),
  userId: z.string().min(1),
});

async function requireMe() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return null;
  return prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
}

function withInternalActor(headers: Record<string, string>, me: { id: string }) {
  return { ...headers, "x-internal-actor-user-id": me.id };
}

async function requireOwner(me: { id: string }, repoId: string): Promise<boolean> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  let repo: GhRepo;
  try {
    const res = await fetch(new URL(`/repos/${encodeURIComponent(repoId)}`, baseUrl), {
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { repo: GhRepo };
    repo = data.repo;
  } catch {
    return false;
  }

  return repo.ownerId === me.id;
}

async function getRepoOwnerId(repoId: string): Promise<string | null> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  try {
    const res = await fetch(new URL(`/repos/${encodeURIComponent(repoId)}`, baseUrl), {
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { repo: GhRepo };
    return data.repo?.ownerId ?? null;
  } catch {
    return null;
  }
}

type UpstreamGrant = {
  userId: string;
  userHandle: string | null;
  role: z.infer<typeof roleSchema>;
  repoId: string;
};

async function fetchUpstreamGrants(apiKey: string, me: { id: string }, repoId: string): Promise<UpstreamGrant[]> {
  const upstream = new URL("/grants", getGhAuthBaseUrl());
  upstream.searchParams.set("repoId", repoId);

  const res = await fetch(upstream.toString(), {
    method: "GET",
    headers: {
      accept: "application/json",
      "x-internal-api-key": apiKey,
      "x-internal-actor-user-id": me.id,
    },
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || `upstream error (${res.status})`);

  const parsed = JSON.parse(text) as unknown;
  const grantsValue =
    parsed && typeof parsed === "object" && "grants" in parsed
      ? (parsed as Record<string, unknown>).grants
      : undefined;
  const grants = Array.isArray(grantsValue) ? grantsValue : [];

  return grants
    .map((g) => {
      const rec = g && typeof g === "object" ? (g as Record<string, unknown>) : {};
      const userHandleVal = rec.userHandle;
      return {
        userId: String(rec.userId ?? ""),
        userHandle:
          userHandleVal === null || typeof userHandleVal === "string"
            ? (userHandleVal as string | null)
            : null,
        role: roleSchema.parse(rec.role),
        repoId: String(rec.repoId ?? ""),
      };
    })
    .filter((g) => g.userId && g.repoId);
}

async function canManageMembers(me: { id: string }, repoId: string, apiKey: string): Promise<boolean> {
  const ownerId = await getRepoOwnerId(repoId);
  if (ownerId && ownerId === me.id) return true;

  try {
    const grants = await fetchUpstreamGrants(apiKey, me, repoId);
    const mine = grants.find((g) => g.userId === me.id);
    return Boolean(mine && (mine.role === "OWNER" || mine.role === "ADMIN"));
  } catch {
    return false;
  }
}

function getGhAuthHeaders(apiKey: string, me: { id: string }) {
  return withInternalActor(
    {
      accept: "application/json",
      "content-type": "application/json",
      "x-internal-api-key": apiKey,
    },
    me,
  );
}

function getGhAuthInternalApiKeyOrThrow() {
  const apiKey = getInternalApiKey();
  if (!apiKey) throw new Error("missing_config");
  return apiKey;
}

export async function GET(req: Request) {
  const me = await requireMe();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const urlObj = new URL(req.url);
  const parsed = listQuerySchema.safeParse({ repoId: urlObj.searchParams.get("repoId") ?? "" });
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  let apiKey: string;
  try {
    apiKey = getGhAuthInternalApiKeyOrThrow();
  } catch {
    return NextResponse.json({ error: "missing_config" }, { status: 500 });
  }

  if (!(await canManageMembers(me, parsed.data.repoId, apiKey))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  try {
    const grants = await fetchUpstreamGrants(apiKey, me, parsed.data.repoId);
    return NextResponse.json({ grants });
  } catch (err) {
    return NextResponse.json(
      {
        error: "upstream_error",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }
}

export async function POST(req: Request) {
  const me = await requireMe();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  // Backwards-compatible: if no userHandle provided, treat as "ensure owner grant".
  const asUpsert = upsertBodySchema.safeParse(raw);
  const asUpsertByUserId = upsertByUserIdBodySchema.safeParse(raw);
  const asEnsure = ensureOwnerBodySchema.safeParse(raw);

  let apiKey: string;
  try {
    apiKey = getGhAuthInternalApiKeyOrThrow();
  } catch {
    return NextResponse.json({ error: "missing_config" }, { status: 500 });
  }

  const repoId = asUpsert.success
    ? asUpsert.data.repoId
    : asUpsertByUserId.success
      ? asUpsertByUserId.data.repoId
      : asEnsure.success
        ? asEnsure.data.repoId
        : null;
  if (!repoId) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  // ensure-owner should only be callable by the owner (best-effort safety)
  if (asEnsure.success) {
    if (!(await requireOwner(me, repoId))) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  } else {
    if (!(await canManageMembers(me, repoId, apiKey))) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  const url = new URL("/grants", getGhAuthBaseUrl());

  let bodyToSend: { userId: string; userHandle?: string; repoId: string; role: string };
  if (asUpsertByUserId.success) {
    bodyToSend = {
      userId: asUpsertByUserId.data.userId,
      repoId: asUpsertByUserId.data.repoId,
      role: asUpsertByUserId.data.role,
    };
  } else if (asUpsert.success) {
    const user = await prisma.user.findUnique({ where: { username: asUpsert.data.userHandle }, select: { id: true, username: true } });
    if (!user) return NextResponse.json({ error: "user_not_found" }, { status: 404 });

    bodyToSend = {
      userId: user.id,
      userHandle: user.username,
      repoId: asUpsert.data.repoId,
      role: asUpsert.data.role,
    };
  } else if (asEnsure.success) {
    bodyToSend = {
      userId: me.id,
      userHandle: me.username,
      repoId: asEnsure.data.repoId,
      role: asEnsure.data.role,
    };
  } else {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const bodyWithActor = {
    ...bodyToSend,
    actorUserId: me.id,
    actorUserHandle: me.username,
  };

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      headers: getGhAuthHeaders(apiKey, me),
      body: JSON.stringify(bodyWithActor),
    });
  } catch (err) {
    return NextResponse.json(
      { error: "upstream_unreachable", baseUrl: getGhAuthBaseUrl(), details: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }

  const text = await res.text();
  if (!res.ok) return NextResponse.json({ error: "upstream_error", details: text }, { status: 502 });
  try {
    return NextResponse.json(JSON.parse(text));
  } catch {
    return NextResponse.json({ error: "upstream_invalid_json" }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  const me = await requireMe();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const urlObj = new URL(req.url);
  const parsed = deleteQuerySchema.safeParse({
    repoId: urlObj.searchParams.get("repoId") ?? "",
    userId: urlObj.searchParams.get("userId") ?? "",
  });
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  let apiKey: string;
  try {
    apiKey = getGhAuthInternalApiKeyOrThrow();
  } catch {
    return NextResponse.json({ error: "missing_config" }, { status: 500 });
  }

  if (!(await canManageMembers(me, parsed.data.repoId, apiKey))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const upstream = new URL("/grants", getGhAuthBaseUrl());
  upstream.searchParams.set("repoId", parsed.data.repoId);
  upstream.searchParams.set("userId", parsed.data.userId);
  upstream.searchParams.set("actorUserId", me.id);
  if (me.username) upstream.searchParams.set("actorUserHandle", me.username);

  let res: Response;
  try {
    res = await fetch(upstream.toString(), {
      method: "DELETE",
      headers: {
        accept: "application/json",
        "x-internal-api-key": apiKey,
        "x-internal-actor-user-id": me.id,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: "upstream_unreachable", baseUrl: getGhAuthBaseUrl(), details: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }

  const text = await res.text();
  if (!res.ok) return NextResponse.json({ error: "upstream_error", details: text }, { status: 502 });
  try {
    return NextResponse.json(JSON.parse(text));
  } catch {
    return NextResponse.json({ error: "upstream_invalid_json" }, { status: 502 });
  }
}
