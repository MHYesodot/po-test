import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSiteAdminEmail } from "@/lib/admin";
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
  userId: z.string().min(1).optional(),
  userHandle: z.string().min(1).optional(),
  actorUserId: z.string().min(1).optional(),
  actorUserHandle: z.string().min(1).optional(),
  repoId: z.string().min(1).optional(),
  subjectUserId: z.string().min(1).optional(),
  subjectUserHandle: z.string().min(1).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ error: "unauthorized" }, 401);

    if (!isSiteAdminEmail(email)) return api.json({ error: "forbidden" }, 403);

    // best-effort: ensure user exists in DB (keeps behavior consistent with other proxies)
    const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!me) return api.json({ error: "unauthorized" }, 401);

    const apiKey = getInternalApiKey();
    if (!apiKey) return api.json({ error: "missing_config" }, 500);

    const { searchParams } = new URL(req.url);
    const parsed = querySchema.safeParse(Object.fromEntries(searchParams.entries()));
    if (!parsed.success) return api.json({ error: "invalid_request", details: parsed.error.issues }, 400);

    try {
      const data = await ghAuthFetchJson({
        req,
        method: "GET",
        path: "/audit/admin",
        actorUserId: me.id,
        searchParams: parsed.data,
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
    return api.error(err, 500, { error: "internal_error" });
  }
}
