import { prisma } from "@/lib/prisma";

export type InboxOtherUser = { username: string; name: string | null; avatarUrl: string | null };

type LatestRow = {
  id: string;
  content: string;
  createdAt: Date;
  senderId: string;
  recipientId: string;
  sender: InboxOtherUser;
  recipient: InboxOtherUser;
};

export async function listInboxThreads(args: { meId: string }) {
  const latest: LatestRow[] = await prisma.directMessage.findMany({
    where: {
      OR: [{ senderId: args.meId }, { recipientId: args.meId }],
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      content: true,
      createdAt: true,
      senderId: true,
      recipientId: true,
      sender: { select: { username: true, name: true, avatarUrl: true } },
      recipient: { select: { username: true, name: true, avatarUrl: true } },
    },
  });

  const byUser = new Map<
    string,
    {
      other: InboxOtherUser;
      content: string;
      createdAt: Date;
    }
  >();

  for (const m of latest) {
    const isSender = m.senderId === args.meId;
    const other = isSender ? m.recipient : m.sender;
    if (!byUser.has(other.username)) {
      byUser.set(other.username, {
        other,
        content: m.content,
        createdAt: m.createdAt,
      });
    }
  }

  const threads = Array.from(byUser.values()).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return threads;
}

type ThreadMessageRow = {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  createdAt: Date;
  readAt: Date | null;
};

export async function resolveUserForThread(args: {
  otherId: string | null;
  username: string | null;
}): Promise<{ id: string; username: string; name: string | null; avatarUrl: string | null } | null> {
  if (args.otherId) {
    return prisma.user.findUnique({
      where: { id: args.otherId },
      select: { id: true, username: true, name: true, avatarUrl: true },
    });
  }

  if (!args.username) return null;
  return prisma.user.findUnique({
    where: { username: args.username },
    select: { id: true, username: true, name: true, avatarUrl: true },
  });
}

export async function listThreadMessages(args: {
  meId: string;
  otherId: string;
  after: Date | null;
}): Promise<ThreadMessageRow[]> {
  const findManyArgs = {
    where: {
      OR: [
        { senderId: args.meId, recipientId: args.otherId },
        { senderId: args.otherId, recipientId: args.meId },
      ],
      ...(args.after ? { createdAt: { gt: args.after } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      senderId: true,
      recipientId: true,
      content: true,
      attachmentUrl: true,
      attachmentName: true,
      attachmentMime: true,
      createdAt: true,
      readAt: true,
    },
  } as unknown as Parameters<typeof prisma.directMessage.findMany>[0];

  return (await prisma.directMessage.findMany(findManyArgs)) as unknown as ThreadMessageRow[];
}

export async function getMeUser(args: { meId: string }) {
  return prisma.user.findUnique({
    where: { id: args.meId },
    select: { username: true, name: true, avatarUrl: true },
  });
}

export async function markMessageRead(args: { meId: string; messageId: string }) {
  await prisma.directMessage.updateMany({
    where: { id: args.messageId, recipientId: args.meId, readAt: null },
    data: { readAt: new Date() },
  });
}

type CreatedDirectMessageRow = {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  createdAt: Date;
  readAt: Date | null;
};

export async function getRecipientById(args: { recipientId: string }) {
  return prisma.user.findUnique({
    where: { id: args.recipientId },
    select: { id: true, username: true },
  });
}

export async function createDirectMessage(args: {
  senderId: string;
  recipientId: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
}): Promise<CreatedDirectMessageRow> {
  const createArgs = {
    data: {
      senderId: args.senderId,
      recipientId: args.recipientId,
      content: args.content || "",
      attachmentUrl: args.attachmentUrl,
      attachmentName: args.attachmentName,
      attachmentMime: args.attachmentMime,
    },
    select: {
      id: true,
      senderId: true,
      recipientId: true,
      content: true,
      attachmentUrl: true,
      attachmentName: true,
      attachmentMime: true,
      createdAt: true,
      readAt: true,
    },
  } as unknown as Parameters<typeof prisma.directMessage.create>[0];

  return (await prisma.directMessage.create(createArgs)) as unknown as CreatedDirectMessageRow;
}

export async function findUserIdsByUsernames(args: { usernames: string[] }) {
  if (args.usernames.length === 0) return [] as string[];
  const users = await prisma.user.findMany({
    where: { username: { in: args.usernames } },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export async function resolveSpaceForForward(args: { slug: string }) {
  return prisma.space.findUnique({
    where: { slug: args.slug },
    select: { id: true, type: true },
  });
}

export async function canForwardToSpace(args: { spaceId: string; spaceType: "GROUP" | "PAGE"; meId: string }) {
  const member = await prisma.spaceMember.findFirst({
    where: { spaceId: args.spaceId, userId: args.meId },
    select: { id: true },
  });
  if (member) return true;
  if (args.spaceType === "PAGE") {
    const follow = await prisma.spaceFollow.findFirst({
      where: { spaceId: args.spaceId, userId: args.meId },
      select: { id: true },
    });
    return Boolean(follow);
  }
  return false;
}

export async function listSpaceMemberRecipientIds(args: { spaceId: string; meId: string }) {
  const members = await prisma.spaceMember.findMany({
    where: { spaceId: args.spaceId, userId: { not: args.meId } },
    select: { userId: true },
    take: 50,
  });
  return members.map((m) => m.userId);
}

export async function createManyDirectMessages(args: {
  senderId: string;
  recipientIds: string[];
  content: string;
  attachmentUrl: string;
  attachmentName: string | null;
  attachmentMime: string;
  createdAt: Date;
}) {
  await prisma.directMessage.createMany({
    data: args.recipientIds.map((id) => ({
      senderId: args.senderId,
      recipientId: id,
      content: args.content || "",
      attachmentUrl: args.attachmentUrl,
      attachmentName: args.attachmentName,
      attachmentMime: args.attachmentMime,
      createdAt: args.createdAt,
    })),
  });
}
