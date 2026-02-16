import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";
import { ghAuthFetchJson, getGitHostingAuthBaseUrl } from "@/lib/gitHostingAuthClient";
import { getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return getGitHostingAuthBaseUrl();
}

function getInternalApiKey() {
  return getGitHostingInternalApiKey();
}

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).optional(),
  action: z
    .enum([
      "PAT_CREATED",
      "PAT_REVOKED",
      "GRANT_UPSERTED",
      "GRANT_REVOKED",
      "REPO_CREATED",
      "REPO_UPDATED",
      "REPO_DELETED",
    ])
    .optional(),
});

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) {
      return api.json({ error: "unauthorized" }, 401);
    }

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!me) {
      return api.json({ error: "unauthorized" }, 401);
    }

    const apiKey = getInternalApiKey();
    if (!apiKey) {
      return api.json({ error: "missing_config" }, 500);
    }

    const { searchParams } = api.url;
    const parsed = querySchema.safeParse({
      limit: searchParams.get("limit") ?? undefined,
      cursor: searchParams.get("cursor") ?? undefined,
      action: searchParams.get("action") ?? undefined,
    });
    if (!parsed.success) {
      return api.json({ error: "invalid_request" }, 400);
    }

    try {
      const data = await ghAuthFetchJson({
        req,
        method: "GET",
        path: "/audit",
        actorUserId: me.id,
        searchParams: {
          userId: me.id,
          limit: parsed.data.limit,
          cursor: parsed.data.cursor,
          action: parsed.data.action,
        },
      });
      return api.json(data, 200);
    } catch (err) {
      return api.error(err, 502, {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      });
    }
  } catch (err: unknown) {
    return api.error(err, 500, { error: "audit_failed" });
  }
}
