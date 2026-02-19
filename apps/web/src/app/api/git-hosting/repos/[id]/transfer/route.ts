import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { type GhRepo } from "@/lib/gitHosting";
import { getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { ghAuthFetchJson } from "@/lib/gitHostingAuthClient";
import { ghMetadataFetchJson } from "@/lib/gitHostingMetadataClient";
import { ghStorageFetchJson } from "@/lib/gitHostingStorageClient";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

function getGhAuthInternalApiKey() {
  return getGitHostingInternalApiKey();
}

function normalizeHandle(value: string) {
  return value.trim().replace(/^@+/, "").toLowerCase().slice(0, 50);
}

async function resolveUserByHandleViaWeb(req: Request, handle: string): Promise<{ id: string; username: string } | null> {
  const cookie = req.headers.get("cookie") ?? "";
  const origin = new URL(req.url).origin;
  const url = new URL("/api/internal/users/resolve", origin);
  url.searchParams.set("handle", handle);

  const res = await fetch(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      cookie,
    },
    cache: "no-store",
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`user_resolve_error:${res.status}:${text.slice(0, 500)}`);
  }

  const data = (await res.json()) as { user?: { id?: unknown; username?: unknown } };
  const id = typeof data.user?.id === "string" ? data.user.id : null;
  const username = typeof data.user?.username === "string" ? data.user.username : null;
  if (!id || !username) return null;

  return { id, username };
}

async function fetchRepo(repoId: string): Promise<GhRepo | null> {
  try {
    const data = await ghMetadataFetchJson<{ repo?: GhRepo }>({
      method: "GET",
      path: `/repos/${encodeURIComponent(repoId)}`,
    });
    return data.repo ?? null;
  } catch {
    return null;
  }
}

const bodySchema = z.object({
  toHandle: z.string().min(1).max(50),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const api = createApiResponder(req, "POST");
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ error: "unauthorized" }, 401);
  if (!me.username) return api.json({ error: "unauthorized" }, 401);

  const repo = await fetchRepo(id);
  if (!repo) {
    return api.json({ error: "not_found" }, 404);
  }

  if (repo.ownerId !== me.id) {
    return api.json({ error: "forbidden" }, 403);
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return api.json({ error: "invalid_request" }, 400);
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return api.json({ error: "invalid_request", details: parsed.error.issues }, 400);
  }

  const toHandle = normalizeHandle(parsed.data.toHandle);
  if (!toHandle) {
    return api.json({ error: "invalid_request", message: "Target handle is required" }, 400);
  }

  let target: { id: string; username: string } | null = null;
  try {
    target = await resolveUserByHandleViaWeb(req, toHandle);
  } catch (err) {
    return api.json({ error: "upstream_error", details: err instanceof Error ? err.message : String(err) }, 502);
  }
  if (!target) return api.json({ error: "not_found", message: `User @${toHandle} not found` }, 404);

  if (target.id === me.id) {
    return api.json({ error: "invalid_request", message: "Repo is already owned by that user" }, 400);
  }

  let updated: { repo?: GhRepo };
  try {
    updated = await ghMetadataFetchJson<{ repo?: GhRepo }>({
      method: "PATCH",
      path: `/repos/${encodeURIComponent(repo.id)}`,
      body: {
        ownerType: "USER",
        ownerId: target.id,
        ownerHandle: target.username,
        actorUserId: me.id,
        actorUserHandle: me.username,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("upstream_error:409")) {
      return api.json({ error: "conflict", message: "repo name already exists for target owner" }, 409);
    }
    return api.json({ error: "metadata_error", details: msg.slice(0, 2000) }, 502);
  }

  const internalApiKey = getGhAuthInternalApiKey();
  if (internalApiKey) {
    // Swap owner access:
    // - Ensure new owner has an OWNER grant
    // - Best-effort revoke old owner's explicit grant (metadata owner fallback will also stop applying)
    try {
      await ghAuthFetchJson({
        req,
        method: "POST",
        path: "/grants",
        actorUserId: me.id,
        body: {
          userId: target.id,
          userHandle: target.username,
          repoId: repo.id,
          role: "OWNER",
          actorUserId: me.id,
          actorUserHandle: me.username,
        },
      });
    } catch {
      // ignore
    }

    try {
      await ghAuthFetchJson({
        req,
        method: "DELETE",
        path: "/grants",
        actorUserId: me.id,
        searchParams: {
          repoId: repo.id,
          userId: me.id,
          actorUserId: me.id,
          actorUserHandle: me.username,
        },
      });
    } catch {
      // ignore
    }
  }

  // Create the *new* pretty URL in storage (keep old URLs as aliases).
  try {
    await ghStorageFetchJson({
      req,
      method: "POST",
      path: `/repos/${encodeURIComponent(repo.id)}/init`,
      body: { ownerHandle: target.username, name: (updated.repo?.name ?? repo.name) as string },
    });
  } catch {
    // Best-effort; router can also self-heal.
  }

  return api.json({ ok: true, repo: updated.repo ?? null, newOwner: { id: target.id, handle: target.username } }, 200);
}
