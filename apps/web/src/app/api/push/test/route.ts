import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendPushToUser } from "@/lib/push";

export const runtime = "nodejs";

export async function POST() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return NextResponse.json({ ok: false }, { status: 401 });

  await sendPushToUser(me.id, {
    title: "Test notification",
    body: "Web Push is working.",
    url: "/",
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
