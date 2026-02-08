import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";
import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getInternalApiKey() {
  return process.env.GH_AUTH_INTERNAL_API_KEY ?? null;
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

async function userHasAnyGrant(userId: string, repoId: string): Promise<boolean> {
  const apiKey = getInternalApiKey();
  if (!apiKey) return false;

  try {
    const upstream = new URL("/grants", getGhAuthBaseUrl());
    upstream.searchParams.set("repoId", repoId);

    const res = await fetch(upstream.toString(), {
      method: "GET",
      headers: {
        accept: "application/json",
        "x-internal-api-key": apiKey,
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
  const startMs = Date.now();
  const correlationId = getOrCreateCorrelationIdFromRequest(req);
  const url = new URL(req.url);
  const respond = (payload: unknown, status: number) => {
    logJson("info", "http.api", {
      correlationId,
      method: "GET",
      path: url.pathname,
      status,
      durationMs: Date.now() - startMs,
    });
    const res = NextResponse.json(payload, { status });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  };

  try {
  const owner = (url.searchParams.get("owner") ?? "").trim();
  const name = (url.searchParams.get("name") ?? "").trim();
  if (!owner || !name) {
    return respond({ error: "invalid_request" }, 400);
  }

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return respond({ error: "unauthorized" }, 401);
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) {
    return respond({ error: "unauthorized" }, 401);
  }

  const ownerUser = await prisma.user.findUnique({
    where: { username: owner },
    select: { id: true, username: true },
  });
  if (!ownerUser) {
    return respond({ error: "not_found" }, 404);
  }

  const repos = await fetchReposForOwner(ownerUser.id);
  const repo = repos.find((r) => r?.name === name) ?? null;
  if (!repo) {
    return respond({ error: "not_found" }, 404);
  }

  const allowed = repo.ownerId === me.id || (await userHasAnyGrant(me.id, repo.id));
  if (!allowed) {
    return respond({ error: "forbidden" }, 403);
  }

  return respond(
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
    logJson("error", "http.api_error", {
      correlationId,
      method: "GET",
      path: url.pathname,
      status: 500,
      durationMs: Date.now() - startMs,
      error: serializeError(err),
    });
    return respond({ error: "resolve_failed" }, 500);
  }
}
