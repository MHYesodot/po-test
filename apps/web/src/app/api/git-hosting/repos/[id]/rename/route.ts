import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";

export const runtime = "nodejs";

function getStorageBaseUrl() {
  return process.env.GH_STORAGE_INTERNAL_BASE_URL ?? "http://localhost:7104";
}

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
  name: z.string().min(1).max(200),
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

  const nextName = normalizeRepoName(parsed.data.name);
  if (!nextName) {
    return NextResponse.json({ error: "invalid_request", message: "Repo name is required" }, { status: 400 });
  }

  const metadataBaseUrl = getGitHostingMetadataBaseUrl();
  const patchRes = await fetch(new URL(`/repos/${encodeURIComponent(repo.id)}`, metadataBaseUrl), {
    method: "PATCH",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      name: nextName,
      actorUserId: me.id,
      actorUserHandle: me.username,
    }),
    cache: "no-store",
  });

  if (patchRes.status === 409) {
    const text = await patchRes.text();
    return NextResponse.json({ error: "conflict", message: text || "repo name already exists" }, { status: 409 });
  }

  if (!patchRes.ok) {
    const text = await patchRes.text();
    return NextResponse.json(
      { error: "metadata_error", statusCode: patchRes.status, body: text.slice(0, 2000) },
      { status: 502 },
    );
  }

  const updated = (await patchRes.json()) as { repo?: GhRepo };

  // Ensure the *new* pretty URL exists in storage.
  // This is idempotent and does not remove any prior symlinks, so old URLs keep working as aliases.
  try {
    const storageBaseUrl = getStorageBaseUrl();
    await fetch(new URL(`/repos/${encodeURIComponent(repo.id)}/init`, storageBaseUrl), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ownerHandle: me.username, name: nextName }),
      cache: "no-store",
    });
  } catch {
    // Best-effort; routing will also self-heal via gh-router.
  }

  return NextResponse.json({ ok: true, repo: updated.repo ?? null, normalizedName: nextName });
}
