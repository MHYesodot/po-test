import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getInternalApiKey() {
  return process.env.GH_AUTH_INTERNAL_API_KEY ?? null;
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
  const startMs = Date.now();
  const correlationId = getOrCreateCorrelationIdFromRequest(req);
  const reqUrl = new URL(req.url);
  const respond = (payload: unknown, status: number) => {
    logJson("info", "http.api", {
      correlationId,
      method: "GET",
      path: reqUrl.pathname,
      status,
      durationMs: Date.now() - startMs,
    });
    const res = NextResponse.json(payload, { status });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  };

  try {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return respond({ error: "unauthorized" }, 401);
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) {
    return respond({ error: "unauthorized" }, 401);
  }

  const apiKey = getInternalApiKey();
  if (!apiKey) {
    return respond({ error: "missing_config" }, 500);
  }

  const { searchParams } = reqUrl;
  const parsed = querySchema.safeParse({
    limit: searchParams.get("limit") ?? undefined,
    cursor: searchParams.get("cursor") ?? undefined,
    action: searchParams.get("action") ?? undefined,
  });
  if (!parsed.success) {
    return respond({ error: "invalid_request" }, 400);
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
        "x-internal-api-key": apiKey,
        "x-internal-actor-user-id": me.id,
      },
      cache: "no-store",
    });
  } catch (err) {
    logJson("error", "http.api_error", {
      correlationId,
      method: "GET",
      path: reqUrl.pathname,
      status: 502,
      durationMs: Date.now() - startMs,
      error: serializeError(err),
    });
    return respond(
      {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      },
      502,
    );
  }

  const text = await res.text();
  if (!res.ok) {
    return respond({ error: "upstream_error", details: text }, 502);
  }

  try {
    return respond(JSON.parse(text), 200);
  } catch {
    return respond({ error: "upstream_invalid_json" }, 502);
  }
  } catch (err: unknown) {
    logJson("error", "http.api_error", {
      correlationId,
      method: "GET",
      path: reqUrl.pathname,
      status: 500,
      durationMs: Date.now() - startMs,
      error: serializeError(err),
    });
    return respond({ error: "audit_failed" }, 500);
  }
}
