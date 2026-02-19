import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { type GhRepo } from "@/lib/gitHosting";
import { createApiResponder } from "@/lib/observability/http";
import { ghAuthFetchJson } from "@/lib/gitHostingAuthClient";
import { ghMetadataFetchJson } from "@/lib/gitHostingMetadataClient";
import { getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

function getInternalApiKey() {
  return getGitHostingInternalApiKey();
}

async function fetchRepoByOwnerHandleName(req: Request, ownerHandle: string, name: string): Promise<GhRepo | null> {
  try {
    const data = await ghMetadataFetchJson<{ repo?: GhRepo }>({
      req,
      method: "GET",
      path: "/repos/resolve",
      searchParams: { ownerType: "USER", ownerHandle, name },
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

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  try {
    const owner = (api.url.searchParams.get("owner") ?? "").trim();
    const name = (api.url.searchParams.get("name") ?? "").trim();
    if (!owner || !name) {
      return api.json({ error: "invalid_request" }, 400);
    }

    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id) return api.json({ error: "unauthorized" }, 401);

    const repo = await fetchRepoByOwnerHandleName(req, owner, name);
    if (!repo) return api.json({ error: "not_found" }, 404);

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
