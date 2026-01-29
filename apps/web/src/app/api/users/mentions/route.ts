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

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return NextResponse.json({ users: [] }, { status: 200 });

  if (!q) {
    const friendships = await prisma.friendship.findMany({
      where: {
        status: "ACCEPTED",
        OR: [{ requesterId: me.id }, { addresseeId: me.id }],
      },
      select: { requesterId: true, addresseeId: true },
      take: 200,
    });

    const friendIds = friendships
      .map((f) => (f.requesterId === me.id ? f.addresseeId : f.requesterId))
      .filter(Boolean);

    const following = await prisma.userFollow.findMany({
      where: { followerId: me.id },
      select: { followingId: true },
      take: 200,
    });

    const followingIds = following.map((f) => f.followingId);

    const uniqueIds = Array.from(new Set([...friendIds, ...followingIds])).filter((id) => id !== me.id);
    if (uniqueIds.length === 0) return NextResponse.json({ users: [] }, { status: 200 });

    const users = await prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      orderBy: [{ username: "asc" }],
      take: 10,
      select: { username: true, name: true, avatarUrl: true },
    });

    return NextResponse.json({ users }, { status: 200 });
  }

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
