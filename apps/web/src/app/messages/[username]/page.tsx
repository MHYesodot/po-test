import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { sendDirectMessage } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SubmitButton } from "@/components/SubmitButton";
import { RealtimeRefreshOnEvents } from "@/components/RealtimeRefreshOnEvents";

type MessageRow = {
  id: string;
  senderId: string;
  content: string;
  createdAt: Date;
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

  const messages: MessageRow[] = await prisma.directMessage.findMany({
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
      content: true,
      createdAt: true,
    },
  });

  await prisma.directMessage.updateMany({
    where: { senderId: other.id, recipientId: me.id, readAt: null },
    data: { readAt: new Date() },
  });

  return (
    <main className="space-y-4">
      <RealtimeRefreshOnEvents events={["dm:new"]} />
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {other.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={other.avatarUrl} alt={other.name ?? other.username} className="h-10 w-10 rounded-full object-cover" />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border/60 bg-muted text-sm font-medium">
              {(other.name ?? other.username).slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="text-xl font-semibold">{other.name ?? other.username}</h1>
            <p className="text-sm text-muted-foreground">@{other.username}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link href={`/u/${other.username}`} className="ui-link text-sm">
            Profile
          </Link>
          <Link href="/messages" className="ui-link text-sm">
            Back
          </Link>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-border/60 bg-card p-3">
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages yet. Say hi.</p>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === me.id;
            return (
              <div key={m.id} className={mine ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={
                    mine
                      ? "max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                      : "max-w-[85%] rounded-lg border border-border/60 bg-background px-3 py-2 text-sm"
                  }
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>
                  <div className={mine ? "mt-1 text-[10px] text-primary-foreground/80" : "mt-1 text-[10px] text-muted-foreground"}>
                    {m.createdAt.toLocaleString()}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form action={sendDirectMessage} className="space-y-2">
        <input type="hidden" name="recipientId" value={other.id} />
        <input type="hidden" name="returnTo" value={`/messages/${other.username}`} />
        <textarea
          name="content"
          rows={3}
          required
          className="ui-textarea"
          placeholder="Write a message…"
        />
        <SubmitButton className="ui-btn ui-btn-primary px-4" pendingText="Sending…">
          Send
        </SubmitButton>
      </form>
    </main>
  );
}
