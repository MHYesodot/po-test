import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GIT_HOSTING_AUTH_BASE_URL || "http://localhost:3001";
}

function getInternalApiKey() {
  return process.env.GIT_HOSTING_INTERNAL_API_KEY || "";
}

const listQuerySchema = z.object({
  repoId: z.string().min(1),
});

const upsertBodySchema = z.object({
  userId: z.string().min(1).optional(),
  userHandle: z.string().min(1).max(50).optional(),
  repoId: z.string().min(1),
  role: z.string().min(1),
});

const deleteQuerySchema = z.object({
  repoId: z.string().min(1),
  userId: z.string().min(1),
});

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ error: "unauthorized" }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (!me) return api.json({ error: "unauthorized" }, 401);

    const apiKey = getInternalApiKey();
    if (!apiKey) return api.json({ error: "missing_config" }, 500);

    const urlObj = new URL(req.url);
    const parsed = listQuerySchema.safeParse({ repoId: urlObj.searchParams.get("repoId") ?? "" });
    if (!parsed.success) return api.json({ error: "invalid_request" }, 400);

    const upstream = new URL("/grants", getGhAuthBaseUrl());
    upstream.searchParams.set("repoId", parsed.data.repoId);
    upstream.searchParams.set("actorUserId", me.id);
    if (me.username) upstream.searchParams.set("actorUserHandle", me.username);

    let res: Response;
    try {
      res = await fetch(upstream.toString(), {
        method: "GET",
        headers: {
          accept: "application/json",
          "x-internal-api-key": apiKey,
          "x-internal-actor-user-id": me.id,
        },
      });
    } catch (err) {
      return api.error(err, 502, {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      });
    }

    const text = await res.text();
    if (!res.ok) return api.json({ error: "upstream_error", details: text }, 502);
    try {
      return api.json(JSON.parse(text), 200);
    } catch {
      return api.json({ error: "upstream_invalid_json" }, 502);
    }
  } catch (err: unknown) {
    return api.error(err, 500, { error: "internal_error" });
  }
}

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ error: "unauthorized" }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (!me) return api.json({ error: "unauthorized" }, 401);

    const apiKey = getInternalApiKey();
    if (!apiKey) return api.json({ error: "missing_config" }, 500);

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return api.json({ error: "invalid_request" }, 400);
    }

    const parsed = upsertBodySchema.safeParse(raw);
    if (!parsed.success) return api.json({ error: "invalid_request" }, 400);

    const upstream = new URL("/grants", getGhAuthBaseUrl());
    const bodyWithActor = {
      ...parsed.data,
      actorUserId: me.id,
      actorUserHandle: me.username,
    };

    let res: Response;
    try {
      res = await fetch(upstream.toString(), {
        method: "POST",
        headers: {
          accept: "application/json",
          "x-internal-api-key": apiKey,
          "x-internal-actor-user-id": me.id,
          "content-type": "application/json",
        },
        body: JSON.stringify(bodyWithActor),
      });
    } catch (err) {
      return api.error(err, 502, {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      });
    }

    const text = await res.text();
    if (!res.ok) return api.json({ error: "upstream_error", details: text }, 502);
    try {
      return api.json(JSON.parse(text), 200);
    } catch {
      return api.json({ error: "upstream_invalid_json" }, 502);
    }
  } catch (err: unknown) {
    return api.error(err, 500, { error: "internal_error" });
  }
}

export async function DELETE(req: Request) {
  const api = createApiResponder(req, "DELETE");
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ error: "unauthorized" }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (!me) return api.json({ error: "unauthorized" }, 401);

    const apiKey = getInternalApiKey();
    if (!apiKey) return api.json({ error: "missing_config" }, 500);

    const urlObj = new URL(req.url);
    const parsed = deleteQuerySchema.safeParse({
      repoId: urlObj.searchParams.get("repoId") ?? "",
      userId: urlObj.searchParams.get("userId") ?? "",
    });
    if (!parsed.success) return api.json({ error: "invalid_request" }, 400);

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
      return api.error(err, 502, {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      });
    }

    const text = await res.text();
    if (!res.ok) return api.json({ error: "upstream_error", details: text }, 502);
    try {
      return api.json(JSON.parse(text), 200);
    } catch {
      return api.json({ error: "upstream_invalid_json" }, 502);
    }
  } catch (err: unknown) {
    return api.error(err, 500, { error: "internal_error" });
  }
}
