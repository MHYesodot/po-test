import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { type GhRepo } from "@/lib/gitHosting";
import { ghAuthFetchJson, getGitHostingAuthBaseUrl } from "@/lib/gitHostingAuthClient";
import { ghMetadataFetchJson } from "@/lib/gitHostingMetadataClient";
import { getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return getGitHostingAuthBaseUrl();
}

function getInternalApiKey() {
  return getGitHostingInternalApiKey();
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

async function userHasAnyGrant(req: Request, userId: string, repoId: string): Promise<boolean> {
  const apiKey = getInternalApiKey();
  if (!apiKey) return false;

  try {
    const data = await ghAuthFetchJson<{
      grants?: Array<{ userId: string; role: string }>;
    }>({
      req,
      method: "GET",
      path: "/grants",
      actorUserId: userId,
      searchParams: { repoId },
    });
    const grants = Array.isArray(data.grants) ? data.grants : [];
    return grants.some((g) => g.userId === userId);
  } catch {
    return false;
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const repo = await fetchRepo(id);
  if (!repo) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const allowed = repo.ownerId === me.id || (await userHasAnyGrant(req, me.id, repo.id));
  if (!allowed) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  return NextResponse.json({
    repo: {
      id: repo.id,
      name: repo.name,
      visibility: repo.visibility,
      ownerId: repo.ownerId,
      archivedAt: repo.archivedAt ?? null,
      deletedAt: repo.deletedAt ?? null,
    },
  });
}
