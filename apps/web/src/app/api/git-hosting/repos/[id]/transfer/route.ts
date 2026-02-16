import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getGhAuthInternalApiKey() {
  return getGitHostingInternalApiKey();
}

function getStorageBaseUrl() {
  return process.env.GH_STORAGE_INTERNAL_BASE_URL ?? "http://localhost:7104";
}

function normalizeHandle(value: string) {
  return value.trim().replace(/^@+/, "").toLowerCase().slice(0, 50);
}

async function fetchRepo(repoId: string): Promise<GhRepo | null> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  const res = await fetch(new URL(`/repos/${encodeURIComponent(repoId)}`, baseUrl), {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { repo?: GhRepo };
  return data.repo ?? null;
}

const bodySchema = z.object({
  toHandle: z.string().min(1).max(50),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const repo = await fetchRepo(id);
  if (!repo) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  if (repo.ownerId !== me.id) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request", details: parsed.error.issues }, { status: 400 });
  }

  const toHandle = normalizeHandle(parsed.data.toHandle);
  if (!toHandle) {
    return NextResponse.json({ error: "invalid_request", message: "Target handle is required" }, { status: 400 });
  }

  const target = await prisma.user.findUnique({ where: { username: toHandle }, select: { id: true, username: true } });
  if (!target) {
    return NextResponse.json({ error: "not_found", message: `User @${toHandle} not found` }, { status: 404 });
  }

  if (target.id === me.id) {
    return NextResponse.json({ error: "invalid_request", message: "Repo is already owned by that user" }, { status: 400 });
  }

  const metadataBaseUrl = getGitHostingMetadataBaseUrl();
  const patchRes = await fetch(new URL(`/repos/${encodeURIComponent(repo.id)}`, metadataBaseUrl), {
    method: "PATCH",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      ownerType: "USER",
      ownerId: target.id,
      ownerHandle: target.username,
      actorUserId: me.id,
      actorUserHandle: me.username,
    }),
    cache: "no-store",
  });

  if (patchRes.status === 409) {
    const text = await patchRes.text();
    return NextResponse.json(
      { error: "conflict", message: text || "repo name already exists for target owner" },
      { status: 409 },
    );
  }

  if (!patchRes.ok) {
    const text = await patchRes.text();
    return NextResponse.json(
      { error: "metadata_error", statusCode: patchRes.status, body: text.slice(0, 2000) },
      { status: 502 },
    );
  }

  const updated = (await patchRes.json()) as { repo?: GhRepo };

  const internalApiKey = getGhAuthInternalApiKey();
  if (internalApiKey) {
    // Swap owner access:
    // - Ensure new owner has an OWNER grant
    // - Best-effort revoke old owner's explicit grant (metadata owner fallback will also stop applying)
    try {
      await fetch(new URL("/grants", getGhAuthBaseUrl()), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          ...buildGitHostingInternalHeaders({ apiKey: internalApiKey, req, actorUserId: me.id }),
        },
        body: JSON.stringify({
          userId: target.id,
          userHandle: target.username,
          repoId: repo.id,
          role: "OWNER",
          actorUserId: me.id,
          actorUserHandle: me.username,
        }),
        cache: "no-store",
      });
    } catch {
      // ignore
    }

    try {
      const del = new URL("/grants", getGhAuthBaseUrl());
      del.searchParams.set("repoId", repo.id);
      del.searchParams.set("userId", me.id);
      del.searchParams.set("actorUserId", me.id);
      del.searchParams.set("actorUserHandle", me.username);

      await fetch(del.toString(), {
        method: "DELETE",
        headers: { accept: "application/json", ...buildGitHostingInternalHeaders({ apiKey: internalApiKey, req, actorUserId: me.id }) },
        cache: "no-store",
      });
    } catch {
      // ignore
    }
  }

  // Create the *new* pretty URL in storage (keep old URLs as aliases).
  try {
    await fetch(new URL(`/repos/${encodeURIComponent(repo.id)}/init`, getStorageBaseUrl()), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ownerHandle: target.username, name: (updated.repo?.name ?? repo.name) as string }),
      cache: "no-store",
    });
  } catch {
    // Best-effort; router can also self-heal.
  }

  return NextResponse.json({ ok: true, repo: updated.repo ?? null, newOwner: { id: target.id, handle: target.username } });
}
