import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";
import { createApiResponder } from "@/lib/observability/http";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getInternalApiKey() {
  return getGitHostingInternalApiKey();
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

async function userHasAnyGrant(req: Request, userId: string, repoId: string): Promise<boolean> {
  const apiKey = getInternalApiKey();
  if (!apiKey) return false;

  try {
    const upstream = new URL("/grants", getGhAuthBaseUrl());
    upstream.searchParams.set("repoId", repoId);

    const res = await fetch(upstream.toString(), {
      method: "GET",
      headers: {
        accept: "application/json",
        ...buildGitHostingInternalHeaders({ apiKey, req }),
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
  const api = createApiResponder(req, "GET");

  try {
    const owner = (api.url.searchParams.get("owner") ?? "").trim();
    const name = (api.url.searchParams.get("name") ?? "").trim();
    if (!owner || !name) {
      return api.json({ error: "invalid_request" }, 400);
    }

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return api.json({ error: "unauthorized" }, 401);
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) {
    return api.json({ error: "unauthorized" }, 401);
  }

  const ownerUser = await prisma.user.findUnique({
    where: { username: owner },
    select: { id: true, username: true },
  });
  if (!ownerUser) {
    return api.json({ error: "not_found" }, 404);
  }

  const repos = await fetchReposForOwner(ownerUser.id);
  const repo = repos.find((r) => r?.name === name) ?? null;
  if (!repo) {
    return api.json({ error: "not_found" }, 404);
  }

  const allowed = repo.ownerId === me.id || (await userHasAnyGrant(req, me.id, repo.id));
  if (!allowed) {
    return api.json({ error: "forbidden" }, 403);
  }

  return api.json(
    {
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
    },
    200,
  );
  } catch (err: unknown) {
    return api.error(err, 500, { error: "resolve_failed" });
  }
}
