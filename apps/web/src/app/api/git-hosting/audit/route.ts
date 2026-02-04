import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const apiKey = getInternalApiKey();
  if (!apiKey) {
    return NextResponse.json({ error: "missing_config" }, { status: 500 });
  }

  const { searchParams } = new URL(req.url);
  const parsed = querySchema.safeParse({
    limit: searchParams.get("limit") ?? undefined,
    cursor: searchParams.get("cursor") ?? undefined,
    action: searchParams.get("action") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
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
    return NextResponse.json(
      {
        error: "upstream_unreachable",
        baseUrl: getGhAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }

  const text = await res.text();
  if (!res.ok) {
    return NextResponse.json({ error: "upstream_error", details: text }, { status: 502 });
  }

  try {
    return NextResponse.json(JSON.parse(text));
  } catch {
    return NextResponse.json({ error: "upstream_invalid_json" }, { status: 502 });
  }
}
