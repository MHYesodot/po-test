import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";
import { ghAuthFetchJson, getGitHostingAuthBaseUrl } from "@/lib/gitHostingAuthClient";
import { getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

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
  const email = session?.user?.email;
  if (!email) {
    return api.json({ error: "unauthorized" }, 401);
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) {
    return api.json({ error: "unauthorized" }, 401);
  }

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
