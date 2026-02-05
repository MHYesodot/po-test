import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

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

async function fetchReposForOwner(ownerId: string): Promise<GhRepo[]> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  const url = new URL("/repos", baseUrl);
  url.searchParams.set("ownerType", "USER");
  url.searchParams.set("ownerId", ownerId);

  const res = await fetch(url, {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { repos?: GhRepo[] };
  return Array.isArray(data.repos) ? data.repos : [];
}

async function userHasAnyGrant(userId: string, repoId: string): Promise<boolean> {
  const apiKey = getInternalApiKey();
  if (!apiKey) return false;

  try {
    const upstream = new URL("/grants", getGhAuthBaseUrl());
    upstream.searchParams.set("repoId", repoId);

    const res = await fetch(upstream.toString(), {
      method: "GET",
      headers: {
        accept: "application/json",
        "x-internal-api-key": apiKey,
      },
      cache: "no-store",
    });

    if (!res.ok) return false;

    const data = (await res.json()) as {
      grants?: Array<{ userId: string; role: string }>;
    };
    const grants = Array.isArray(data.grants) ? data.grants : [];
    return grants.some((g) => g.userId === userId);
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const owner = (url.searchParams.get("owner") ?? "").trim();
  const name = (url.searchParams.get("name") ?? "").trim();
  if (!owner || !name) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const ownerUser = await prisma.user.findUnique({
    where: { username: owner },
    select: { id: true, username: true },
  });
  if (!ownerUser) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const repos = await fetchReposForOwner(ownerUser.id);
  const repo = repos.find((r) => r?.name === name) ?? null;
  if (!repo) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const allowed = repo.ownerId === me.id || (await userHasAnyGrant(me.id, repo.id));
  if (!allowed) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  return NextResponse.json({
    repo: {
      id: repo.id,
      name: repo.name,
      visibility: repo.visibility,
      ownerId: repo.ownerId,
      ownerHandle: repo.ownerHandle ?? owner,
      archivedAt: repo.archivedAt ?? null,
      deletedAt: repo.deletedAt ?? null,
      defaultBranch: repo.defaultBranch,
    },
  });
}
