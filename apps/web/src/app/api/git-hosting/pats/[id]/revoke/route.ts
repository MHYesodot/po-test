import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export const runtime = "nodejs";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getInternalApiKey() {
  return getGitHostingInternalApiKey();
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;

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

  const url = new URL(`/pats/${encodeURIComponent(id)}/revoke`, getGhAuthBaseUrl());
  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...buildGitHostingInternalHeaders({ apiKey, req, actorUserId: me.id }),
      },
      body: JSON.stringify({ userId: me.id, userHandle: me.username }),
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
