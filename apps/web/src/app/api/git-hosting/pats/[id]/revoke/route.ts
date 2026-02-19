import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { ghAuthFetchJson, getGitHostingAuthBaseUrl } from "@/lib/gitHostingAuthClient";
import { getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return getGitHostingAuthBaseUrl();
}

function getInternalApiKey() {
  return getGitHostingInternalApiKey();
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const api = createApiResponder(req, "POST");
  const { id } = await ctx.params;

  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ error: "unauthorized" }, 401);
  if (!me.username) return api.json({ error: "unauthorized" }, 401);

  const apiKey = getInternalApiKey();
  if (!apiKey) {
    return api.json({ error: "missing_config" }, 500);
  }

  try {
    const data = await ghAuthFetchJson({
      req,
      method: "POST",
      path: `/pats/${encodeURIComponent(id)}/revoke`,
      actorUserId: me.id,
      body: { userId: me.id, userHandle: me.username },
    });
    return api.json(data, 200);
  } catch (err) {
    return api.json(
      {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      },
      502,
    );
  }
}
