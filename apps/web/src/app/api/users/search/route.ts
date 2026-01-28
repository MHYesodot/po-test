import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ users: [] }, { status: 200 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length === 0) return NextResponse.json({ users: [] }, { status: 200 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return NextResponse.json({ users: [] }, { status: 200 });

  const users = await prisma.user.findMany({
    where: {
      id: { not: me.id },
      OR: [
        { username: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: [{ username: "asc" }],
    take: 10,
    select: { username: true, name: true, avatarUrl: true },
  });

  return NextResponse.json({ users }, { status: 200 });
}
