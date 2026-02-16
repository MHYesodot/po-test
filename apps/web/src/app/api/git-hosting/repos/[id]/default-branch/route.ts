import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { type GhRepo } from "@/lib/gitHosting";
import { ghMetadataFetchJson } from "@/lib/gitHostingMetadataClient";
import { ghStorageFetchJson } from "@/lib/gitHostingStorageClient";

export const runtime = "nodejs";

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
  defaultBranch: z.string().min(1).max(200),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const repo = await fetchRepo(id);
  if (!repo) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (repo.ownerId !== me.id) return NextResponse.json({ error: "forbidden" }, { status: 403 });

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

  let updated: { repo?: GhRepo };
  try {
    updated = await ghMetadataFetchJson<{ repo?: GhRepo }>({
      method: "PATCH",
      path: `/repos/${encodeURIComponent(repo.id)}`,
      body: {
        defaultBranch: parsed.data.defaultBranch,
        actorUserId: me.id,
        actorUserHandle: me.username,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: "metadata_error", details: msg.slice(0, 2000) }, { status: 502 });
  }

  // Best-effort: update bare repo HEAD to match defaultBranch.
  try {
    await ghStorageFetchJson({
      req,
      method: "POST",
      path: `/repos/${encodeURIComponent(repo.id)}/default-branch`,
      body: { defaultBranch: parsed.data.defaultBranch },
    });
  } catch {
    // ignore; browse uses metadata defaultBranch anyway
  }

  return NextResponse.json({ ok: true, repo: updated.repo ?? null });
}
