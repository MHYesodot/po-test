import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";
import { type GhRepo } from "@/lib/gitHosting";
import { ghMetadataFetchJson } from "@/lib/gitHostingMetadataClient";
import { ghStorageFetchJson } from "@/lib/gitHostingStorageClient";

export const runtime = "nodejs";

function normalizeRepoName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 200);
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
  name: z.string().min(1).max(200),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const api = createApiResponder(req, "POST");
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return api.json({ error: "unauthorized" }, 401);
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) {
    return api.json({ error: "unauthorized" }, 401);
  }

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

  const nextName = normalizeRepoName(parsed.data.name);
  if (!nextName) {
    return api.json({ error: "invalid_request", message: "Repo name is required" }, 400);
  }

  let updated: { repo?: GhRepo };
  try {
    updated = await ghMetadataFetchJson<{ repo?: GhRepo }>({
      method: "PATCH",
      path: `/repos/${encodeURIComponent(repo.id)}`,
      body: {
        name: nextName,
        actorUserId: me.id,
        actorUserHandle: me.username,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Preserve existing conflict semantics best-effort.
    if (msg.includes("upstream_error:409")) {
      return api.json({ error: "conflict", message: "repo name already exists" }, 409);
    }
    return api.json({ error: "metadata_error", details: msg.slice(0, 2000) }, 502);
  }

  // Ensure the *new* pretty URL exists in storage.
  // This is idempotent and does not remove any prior symlinks, so old URLs keep working as aliases.
  try {
    await ghStorageFetchJson({
      req,
      method: "POST",
      path: `/repos/${encodeURIComponent(repo.id)}/init`,
      body: { ownerHandle: me.username, name: nextName },
    });
  } catch {
    // Best-effort; routing will also self-heal via gh-router.
  }

  return api.json({ ok: true, repo: updated.repo ?? null, normalizedName: nextName }, 200);
}
