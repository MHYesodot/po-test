import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { type GhRepo } from "@/lib/gitHosting";
import { ghMetadataFetchJson } from "@/lib/gitHostingMetadataClient";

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

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const repo = await fetchRepo(id);
  if (!repo) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (repo.ownerId !== me.id) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  try {
    await ghMetadataFetchJson({
      method: "DELETE",
      path: `/repos/${encodeURIComponent(repo.id)}`,
      body: {
        actorUserId: me.id,
        actorUserHandle: me.username,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: "metadata_error", details: msg.slice(0, 2000) }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
