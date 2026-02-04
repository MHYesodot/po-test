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

const createBodySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  scopes: z.array(z.enum(["REPO_READ", "REPO_WRITE", "REPO_ADMIN"]))
    .min(1)
    .optional(),
  expiresAt: z.string().datetime().optional(),
});

type CreateBody = z.infer<typeof createBodySchema>;

export async function GET() {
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

  const url = new URL("/pats", getGhAuthBaseUrl());
  url.searchParams.set("userId", me.id);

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

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const apiKey = getInternalApiKey();
  if (!apiKey) {
    return NextResponse.json({ error: "missing_config" }, { status: 500 });
  }

  let body: CreateBody;
  try {
    body = createBodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const url = new URL("/pats", getGhAuthBaseUrl());
  const name = body.name?.trim() || "Codeza Git";
  // Least-privilege default: read-only unless explicitly requested.
  const scopes = body.scopes && body.scopes.length > 0 ? body.scopes : (["REPO_READ"] as const);

  const upstreamBody = {
    userId: me.id,
    userHandle: me.username,
    name,
    scopes,
    expiresAt: body.expiresAt,
  };

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "x-internal-api-key": apiKey,
        "x-internal-actor-user-id": me.id,
      },
      body: JSON.stringify(upstreamBody),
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
