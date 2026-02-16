import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { type GhRepo } from "@/lib/gitHosting";
import { createApiResponder } from "@/lib/observability/http";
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

async function fetchReposForOwner(ownerId: string): Promise<GhRepo[]> {
  try {
    const data = await ghMetadataFetchJson<{ repos?: GhRepo[] }>({
      method: "GET",
      path: "/repos",
      searchParams: { ownerType: "USER", ownerId },
    });
    return Array.isArray(data.repos) ? data.repos : [];
  } catch {
    return [];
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
