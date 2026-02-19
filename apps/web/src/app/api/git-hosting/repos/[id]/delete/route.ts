import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { type GhRepo } from "@/lib/gitHosting";
import { ghMetadataFetchJson } from "@/lib/gitHostingMetadataClient";
import { getSessionUser } from "@/lib/userDirectory";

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

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const api = createApiResponder(req, "POST");
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ error: "unauthorized" }, 401);
  if (!me.username) return api.json({ error: "unauthorized" }, 401);

  const repo = await fetchRepo(id);
  if (!repo) return api.json({ error: "not_found" }, 404);

  if (repo.ownerId !== me.id) return api.json({ error: "forbidden" }, 403);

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
    return api.json({ error: "metadata_error", details: msg.slice(0, 2000) }, 502);
  }

  return api.json({ ok: true }, 200);
}
