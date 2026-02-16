import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSiteAdminEmail } from "@/lib/admin";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { getGitHostingAuthBaseUrl, ghAuthFetch } from "@/lib/gitHostingAuthClient";

export const runtime = "nodejs";

function getInternalApiKey() {
  return getGitHostingInternalApiKey();
}

const querySchema = z.object({
  action: z.enum(["PAT_CREATED", "PAT_REVOKED", "GRANT_UPSERTED", "GRANT_REVOKED"]).optional(),
  userId: z.string().min(1).optional(),
  userHandle: z.string().min(1).optional(),
  actorUserId: z.string().min(1).optional(),
  actorUserHandle: z.string().min(1).optional(),
  repoId: z.string().min(1).optional(),
  subjectUserId: z.string().min(1).optional(),
  subjectUserHandle: z.string().min(1).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  maxRows: z.coerce.number().int().min(1).max(100000).optional(),
});

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!isSiteAdminEmail(email)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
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
  const parsed = querySchema.safeParse(Object.fromEntries(searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request", details: parsed.error.issues }, { status: 400 });
  }

  let res: Response;
  try {
    // Note: use the streaming-safe wrapper (not JSON) to avoid consuming the body.
    res = await ghAuthFetch({
      req,
      method: "GET",
      path: "/audit/admin/export",
      accept: "application/x-ndjson",
      actorUserId: me.id,
      searchParams: parsed.data,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "upstream_unreachable",
        baseUrl: getGitHostingAuthBaseUrl(),
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }

  if (!res.ok) {
    const text = await res.text();
    return NextResponse.json({ error: "upstream_error", details: text }, { status: 502 });
  }

  if (!res.body) {
    return NextResponse.json({ error: "upstream_empty_body" }, { status: 502 });
  }

  const headers = new Headers();
  headers.set("cache-control", "no-store");

  const contentType = res.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  else headers.set("content-type", "application/x-ndjson; charset=utf-8");

  const contentDisposition = res.headers.get("content-disposition");
  if (contentDisposition) headers.set("content-disposition", contentDisposition);

  return new Response(res.body, { status: 200, headers });
}
