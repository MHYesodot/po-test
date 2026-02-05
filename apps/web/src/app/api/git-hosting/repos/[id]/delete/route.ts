import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";

export const runtime = "nodejs";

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

  const metadataBaseUrl = getGitHostingMetadataBaseUrl();
  const delRes = await fetch(new URL(`/repos/${encodeURIComponent(repo.id)}`, metadataBaseUrl), {
    method: "DELETE",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      actorUserId: me.id,
      actorUserHandle: me.username,
    }),
    cache: "no-store",
  });

  if (!delRes.ok) {
    const text = await delRes.text();
    return NextResponse.json(
      { error: "metadata_error", statusCode: delRes.status, body: text.slice(0, 2000) },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
