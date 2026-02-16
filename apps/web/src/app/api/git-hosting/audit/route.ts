import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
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

    const url = new URL("/audit", getGhAuthBaseUrl());
    url.searchParams.set("userId", me.id);
    if (parsed.data.limit) url.searchParams.set("limit", String(parsed.data.limit));
    if (parsed.data.cursor) url.searchParams.set("cursor", parsed.data.cursor);
    if (parsed.data.action) url.searchParams.set("action", parsed.data.action);

    let res: Response;
    try {
      res = await fetch(url.toString(), {
        method: "GET",
        headers: {
          accept: "application/json",
          ...buildGitHostingInternalHeaders({ apiKey, req, actorUserId: me.id }),
        },
        cache: "no-store",
      });
    } catch (err) {
      return api.error(err, 502, {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      });
    }

    const text = await res.text();
    if (!res.ok) {
      return api.json({ error: "upstream_error", details: text }, 502);
    }

    try {
      return api.json(JSON.parse(text), 200);
    } catch {
      return api.json({ error: "upstream_invalid_json" }, 502);
    }
  } catch (err: unknown) {
    return api.error(err, 500, { error: "audit_failed" });
  }
}
