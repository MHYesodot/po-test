import { prisma } from "@/lib/prisma";

export type TypeaheadUser = { username: string; name: string | null; avatarUrl: string | null };
export type TypeaheadTopic = { name: string; slug: string };
export type TypeaheadSpace = { slug: string; name: string; type: "GROUP" | "PAGE"; avatarUrl: string | null };

export async function resolveUserByUsername(args: { username: string }): Promise<{ id: string; username: string } | null> {
  const handle = args.username.trim().replace(/^@+/, "");
  if (!handle) return null;
  return prisma.user.findUnique({ where: { username: handle }, select: { id: true, username: true } });
}

export async function searchUsers(args: { meId: string; q: string }): Promise<TypeaheadUser[]> {
  const q = args.q.trim();
  if (!q) return [];

  return prisma.user.findMany({
    where: {
      id: { not: args.meId },
      OR: [
        { username: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: [{ username: "asc" }],
    take: 10,
    select: { username: true, name: true, avatarUrl: true },
  });
}

export async function mentionCandidates(args: { meId: string; q: string }): Promise<TypeaheadUser[]> {
  const q = args.q.trim();

  if (!q) {
    const friendships = await prisma.friendship.findMany({
      where: {
        status: "ACCEPTED",
        OR: [{ requesterId: args.meId }, { addresseeId: args.meId }],
      },
      select: { requesterId: true, addresseeId: true },
      take: 200,
    });

    const friendIds = friendships
      .map((f) => (f.requesterId === args.meId ? f.addresseeId : f.requesterId))
      .filter(Boolean);

    const following = await prisma.userFollow.findMany({
      where: { followerId: args.meId },
      select: { followingId: true },
      take: 200,
    });

    const followingIds = following.map((f) => f.followingId);
    const uniqueIds = Array.from(new Set([...friendIds, ...followingIds])).filter((id) => id !== args.meId);
    if (uniqueIds.length === 0) return [];

    return prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      orderBy: [{ username: "asc" }],
      take: 10,
      select: { username: true, name: true, avatarUrl: true },
    });
  }

  return prisma.user.findMany({
    where: {
      id: { not: args.meId },
      OR: [
        { username: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: [{ username: "asc" }],
    take: 10,
    select: { username: true, name: true, avatarUrl: true },
  });
}

export async function searchTopics(args: { q: string }): Promise<TypeaheadTopic[]> {
  const q = args.q.trim();
  if (!q) return [];

  return prisma.topic.findMany({
    where: {
      OR: [
        { slug: { contains: q.toLowerCase(), mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: [{ name: "asc" }],
    take: 10,
    select: { name: true, slug: true },
  });
}

export async function searchSpaces(args: { q: string }): Promise<TypeaheadSpace[]> {
  const q = args.q.trim();
  if (!q) return [];

  return prisma.space.findMany({
    where: {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: [{ name: "asc" }],
    take: 10,
    select: {
      slug: true,
      name: true,
      type: true,
      avatarUrl: true,
    },
  });
}

export async function getUnreadCounts(args: { meId: string }): Promise<{ notifications: number; messages: number }> {
  const [notifications, messages] = await Promise.all([
    prisma.notification.count({ where: { userId: args.meId, readAt: null, type: { not: "DM" } } }),
    prisma.directMessage.count({ where: { recipientId: args.meId, readAt: null } }),
  ]);

  return { notifications, messages };
}
