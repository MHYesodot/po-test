import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return NextResponse.json({ ok: false }, { status: 401 });

  const url = new URL(req.url);
  const otherId = String(url.searchParams.get("otherId") ?? "").trim();
  const afterRaw = url.searchParams.get("after");

  if (!otherId) return NextResponse.json({ ok: false }, { status: 400 });
  if (otherId === me.id) return NextResponse.json({ ok: false }, { status: 400 });

  let after: Date | null = null;
  if (afterRaw) {
    const d = new Date(String(afterRaw));
    if (Number.isFinite(d.getTime())) after = d;
  }

  const messages = await prisma.directMessage.findMany({
    where: {
      OR: [
        { senderId: me.id, recipientId: otherId },
        { senderId: otherId, recipientId: me.id },
      ],
      ...(after ? { createdAt: { gt: after } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      senderId: true,
      recipientId: true,
      content: true,
      createdAt: true,
      readAt: true,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      messages: messages.map((m) => ({
        id: m.id,
        senderId: m.senderId,
        recipientId: m.recipientId,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
        readAt: m.readAt ? m.readAt.toISOString() : null,
      })),
    },
    { status: 200 },
  );
}
