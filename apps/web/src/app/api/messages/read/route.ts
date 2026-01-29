import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishRealtimeToUser } from "@/lib/realtimePublish";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return NextResponse.json({ ok: false }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const messageId = String((body as { messageId?: unknown })?.messageId ?? "").trim();
  if (!messageId) return NextResponse.json({ ok: false }, { status: 400 });

  await prisma.directMessage.updateMany({
    where: { id: messageId, recipientId: me.id, readAt: null },
    data: { readAt: new Date() },
  });

  await publishRealtimeToUser(me.id, { type: "unread:update" });

  return NextResponse.json({ ok: true }, { status: 200 });
}
