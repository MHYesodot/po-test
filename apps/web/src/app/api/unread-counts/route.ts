import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const prismaAny = prisma as any;

export async function GET() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ notifications: 0, messages: 0 }, { status: 200 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return NextResponse.json({ notifications: 0, messages: 0 }, { status: 200 });

  const [notifications, messages] = await Promise.all([
    prismaAny.notification.count({ where: { userId: me.id, readAt: null } }),
    prismaAny.directMessage.count({ where: { recipientId: me.id, readAt: null } }),
  ]);

  return NextResponse.json({ notifications, messages }, { status: 200 });
}
