import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type UnsubscribeBody = {
  endpoint?: unknown;
};

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return NextResponse.json({ ok: false }, { status: 401 });

  let body: UnsubscribeBody;
  try {
    body = (await req.json()) as UnsubscribeBody;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const endpoint = String(body.endpoint ?? "").trim();
  if (!endpoint) return NextResponse.json({ ok: false }, { status: 400 });

  await prisma.pushSubscription.deleteMany({ where: { userId: me.id, endpoint } });
  return NextResponse.json({ ok: true }, { status: 200 });
}
