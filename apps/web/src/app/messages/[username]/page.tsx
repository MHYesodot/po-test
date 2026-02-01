import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MessageThreadClient } from "@/components/MessageThreadClient";
import { toPublicMediaUrl } from "@/lib/mediaUrl";

function IconArrowLeft({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
    </svg>
  );
}

type MessageRow = {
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

export default async function MessageThreadPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");
  const meBadge = await prisma.user.findUnique({
    where: { id: me.id },
    select: { username: true, name: true, avatarUrl: true },
  });

  const other = await prisma.user.findUnique({
    where: { username },
    select: { id: true, username: true, name: true, avatarUrl: true },
  });
  if (!other) {
    return (
      <main className="space-y-4">
        <p>User not found.</p>
        <Link href="/messages" className="ui-link">
          Back
        </Link>
      </main>
    );
  }

  if (other.id === me.id) {
    redirect("/messages");
  }

  // Prisma TS server can get out of sync with generated client types.
  // Cast via unknown to avoid noisy editor errors while keeping runtime behavior identical.
  const findManyArgs =
    ({
      where: {
        OR: [
          { senderId: me.id, recipientId: other.id },
          { senderId: other.id, recipientId: me.id },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 200,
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
    } as unknown as Parameters<typeof prisma.directMessage.findMany>[0]);

  const messages = (await prisma.directMessage.findMany(findManyArgs)) as unknown as MessageRow[];

  const lastReadIncoming = [...messages]
    .reverse()
    .find((m) => m.senderId === other.id && m.recipientId === me.id && m.readAt);

  const hasUnreadIncoming = messages.some(
    (m) => m.senderId === other.id && m.recipientId === me.id && !m.readAt,
  );

  // If I'm fully caught up (no unread incoming), open at the bottom (latest).
  // Otherwise, open at the last read incoming message for context.
  const lastReadMessageId = hasUnreadIncoming ? (lastReadIncoming?.id ?? null) : null;

  return (
    <main className="fixed left-1/2 top-0 bottom-0 flex w-full max-w-5xl -translate-x-1/2 flex-col gap-3 overflow-hidden px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-0 sm:top-16 sm:gap-4 sm:px-6 sm:py-4 lg:px-8">
      <div className="flex items-center gap-3">
        <Link
          href="/messages"
          className="ui-btn ui-btn-ghost h-10 w-10 shrink-0 rounded-full p-0 text-muted-foreground"
          aria-label="Back"
          title="Back"
        >
          <IconArrowLeft className="h-6 w-6" />
        </Link>

        <Link href={`/u/${other.username}`} className="flex min-w-0 flex-1 items-center gap-3" aria-label="Open profile">
          {other.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={toPublicMediaUrl(other.avatarUrl) ?? other.avatarUrl}
              alt={other.name ?? other.username}
              className="h-10 w-10 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border/60 bg-muted text-sm font-medium">
              {(other.name ?? other.username).slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold">{other.name ?? other.username}</h1>
            <p className="truncate text-sm text-muted-foreground">@{other.username}</p>
          </div>
        </Link>
      </div>

      <MessageThreadClient
        meId={me.id}
        meUser={meBadge ?? { username: me.username, name: null, avatarUrl: null }}
        other={other}
        lastReadMessageId={lastReadMessageId}
        messages={messages.map((m) => ({
          id: m.id,
          senderId: m.senderId,
          recipientId: m.recipientId,
          content: m.content,
          attachmentUrl: m.attachmentUrl ?? null,
          attachmentName: m.attachmentName ?? null,
          attachmentMime: m.attachmentMime ?? null,
          createdAt: m.createdAt.toISOString(),
          readAt: m.readAt ? m.readAt.toISOString() : null,
        }))}
      />
    </main>
  );
}
