import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { markAllNotificationsRead, markNotificationRead } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SubmitButton } from "@/components/SubmitButton";
import { formatUtcYmdHm } from "@/lib/time";
import { RealtimeRefreshOnEvents } from "@/components/RealtimeRefreshOnEvents";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  createdAt: Date;
  readAt: Date | null;
  actor: { username: string; name: string | null; avatarUrl: string | null } | null;
};

export default async function NotificationsPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");

  const items: NotificationItem[] = await prisma.notification.findMany({
    where: { userId: me.id, type: { not: "DM" } },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { actor: { select: { username: true, name: true, avatarUrl: true } } },
  });

  const unreadCount = items.filter((n: NotificationItem) => !n.readAt).length;

  return (
    <main className="space-y-6">
      <RealtimeRefreshOnEvents events={["unread:update"]} />
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up."}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link href={`/u/${me.username}`} className="ui-link text-sm">
            Back
          </Link>
          <form action={markAllNotificationsRead}>
            <SubmitButton className="ui-btn ui-btn-secondary" pendingText="Marking…">
              Mark all read
            </SubmitButton>
          </form>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <p className="text-sm text-muted-foreground">No notifications yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((n) => {
            const actorLabel = n.actor?.name ?? n.actor?.username ?? null;
            return (
              <div
                key={n.id}
                className={
                  n.readAt
                    ? "rounded-lg border border-border/60 bg-card p-3"
                    : "rounded-lg border border-border/60 bg-muted p-3"
                }
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    {n.actor?.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={n.actor.avatarUrl}
                        alt={actorLabel ?? "User"}
                        className="h-9 w-9 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-full border border-border/60 bg-background text-sm font-medium">
                        {(actorLabel ?? "?").slice(0, 1).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="font-semibold">{n.title}</div>
                      {n.body ? <div className="mt-0.5 text-sm text-muted-foreground">{n.body}</div> : null}
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <time>{formatUtcYmdHm(n.createdAt)}</time>
                        <span className="rounded-full border border-border/60 bg-background px-2 py-0.5">{n.type}</span>
                      </div>

                      {n.href ? (
                        <Link href={n.href} className="ui-link mt-2 inline-block text-sm">
                          Open
                        </Link>
                      ) : null}
                    </div>
                  </div>

                  {!n.readAt ? (
                    <form action={markNotificationRead}>
                      <input type="hidden" name="id" value={n.id} />
                      <input type="hidden" name="returnTo" value="/notifications" />
                      <SubmitButton className="ui-btn ui-btn-secondary shrink-0" pendingText="Marking…">
                        Mark read
                      </SubmitButton>
                    </form>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
