import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";
import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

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
  const body = (await req.json().catch(() => null)) as
    | {
        email?: string;
        username?: string;
        password?: string;
        name?: string;
      }
    | null;

  const email = body?.email?.trim().toLowerCase() ?? "";
  const username = body?.username?.trim() ?? "";
  const password = body?.password ?? "";
  const name = body?.name?.trim() || null;

  if (!email || !username || !password) {
    return respond({ error: "Missing fields" }, 400);
  }

  if (password.length < 8) {
    return respond({ error: "Password too short" }, 400);
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { username }] },
    select: { id: true },
  });
  if (existing) {
    return respond({ error: "User already exists" }, 409);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      email,
      username,
      name,
      passwordHash,
    },
    select: { id: true, email: true, username: true },
  });

  return respond({ user }, 201);
  } catch (err: unknown) {
    logJson("error", "http.api_error", {
      correlationId,
      method: "POST",
      path: url.pathname,
      status: 500,
      durationMs: Date.now() - startMs,
      error: serializeError(err),
    });
    return respond({ error: "signup_failed" }, 500);
  }
}
