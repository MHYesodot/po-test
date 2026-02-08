import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

export const runtime = "nodejs";

type SubscribeBody = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
};

export async function POST(req: Request) {
  const startMs = Date.now();
  const correlationId = getOrCreateCorrelationIdFromRequest(req);
  const url = new URL(req.url);
  const respond = (payload: unknown, status: number) => {
    logJson("info", "http.api", {
      correlationId,
      method: "POST",
      path: url.pathname,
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
  if (!email) return respond({ ok: false }, 401);

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return respond({ ok: false }, 401);

  let body: SubscribeBody;
  try {
    body = (await req.json()) as SubscribeBody;
  } catch {
    return respond({ ok: false }, 400);
  }

  const endpoint = String(body.endpoint ?? "").trim();
  const p256dh = String(body.keys?.p256dh ?? "").trim();
  const auth = String(body.keys?.auth ?? "").trim();

  if (!endpoint || !p256dh || !auth) {
    return respond({ ok: false, error: "Invalid subscription" }, 400);
  }

  const userAgent = req.headers.get("user-agent") ?? null;

  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId: me.id, endpoint, p256dh, auth, userAgent },
    update: { userId: me.id, p256dh, auth, userAgent },
  });

  return respond({ ok: true }, 200);
  } catch (err: unknown) {
    logJson("error", "http.api_error", {
      correlationId,
      method: "POST",
      path: url.pathname,
      status: 500,
      durationMs: Date.now() - startMs,
      error: serializeError(err),
    });
    return respond({ ok: false }, 500);
  }
}
