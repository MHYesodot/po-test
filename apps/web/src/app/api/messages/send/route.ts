import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishRealtimeToUser } from "@/lib/realtimePublish";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) return NextResponse.json({ ok: false }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const recipientId = String((body as { recipientId?: unknown })?.recipientId ?? "").trim();
  const content = String((body as { content?: unknown })?.content ?? "").trim();

  if (!recipientId || !content) return NextResponse.json({ ok: false }, { status: 400 });
  if (recipientId === me.id) return NextResponse.json({ ok: false }, { status: 400 });

  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, username: true },
  });
  if (!recipient) return NextResponse.json({ ok: false }, { status: 404 });

  const message = await prisma.directMessage.create({
    data: {
      senderId: me.id,
      recipientId,
      content,
    },
    select: {
      id: true,
      senderId: true,
      recipientId: true,
      content: true,
      createdAt: true,
      readAt: true,
    },
  });

  await prisma.notification.create({
    data: {
      userId: recipientId,
      actorId: me.id,
      type: "DM",
      title: "New message",
      body: content.slice(0, 120),
      href: `/messages/${me.username}`,
    },
  });

  await publishRealtimeToUser(recipientId, { type: "unread:update" });
  await publishRealtimeToUser(recipientId, { type: "dm:new", fromUserId: me.id, toUserId: recipientId });

  // Keep sender updated as well (e.g. inbox list), but chat thread can ignore own events.
  await publishRealtimeToUser(me.id, { type: "dm:new", fromUserId: me.id, toUserId: recipientId });

  return NextResponse.json(
    {
      ok: true,
      message: {
        ...message,
        createdAt: message.createdAt.toISOString(),
        readAt: message.readAt ? message.readAt.toISOString() : null,
      },
    },
    { status: 200 },
  );
}
