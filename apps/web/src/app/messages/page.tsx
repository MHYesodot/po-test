import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MessagesInbox } from "@/components/MessagesInbox";
import { RealtimeRefreshOnEvents } from "@/components/RealtimeRefreshOnEvents";

type LatestRow = {
  id: string;
  content: string;
  createdAt: Date;
  senderId: string;
  recipientId: string;
  sender: { username: string; name: string | null; avatarUrl: string | null };
  recipient: { username: string; name: string | null; avatarUrl: string | null };
};

export default async function MessagesPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");

  const latest: LatestRow[] = await prisma.directMessage.findMany({
    where: {
      OR: [{ senderId: me.id }, { recipientId: me.id }],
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
      other: { username: string; name: string | null; avatarUrl: string | null };
      content: string;
      createdAt: Date;
    }
  >();

  for (const m of latest) {
    const isSender = m.senderId === me.id;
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

  return (
    <>
      <RealtimeRefreshOnEvents events={["dm:new"]} />
      <MessagesInbox
        meUsername={me.username}
        threads={threads.map((t) => ({
          other: t.other,
          content: t.content,
          createdAt: t.createdAt.toISOString(),
        }))}
      />
    </>
  );
}
