import Link from "next/link";
import { headers } from "next/headers";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";

import { MessageThreadClient } from "@/components/MessageThreadClient";
import { authOptions } from "@/lib/auth";
import { toPublicMediaUrl } from "@/lib/mediaUrl";

function IconArrowLeft({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
    </svg>
  );
}

async function getPublicOriginFromRequest(): Promise<string | null> {
  const h = await headers();
  const forwardedHost = h.get("x-forwarded-host") ?? h.get("host");
  if (!forwardedHost) return null;
  const forwardedProto = h.get("x-forwarded-proto") ?? "https";
  return `${forwardedProto}://${forwardedHost}`;
}

type ThreadOtherUser = {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type ThreadMeUser = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type ThreadMessage = {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  createdAt: string;
  readAt: string | null;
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

  const origin = (await getPublicOriginFromRequest()) ?? process.env.NEXTAUTH_URL ?? null;
  if (!origin) redirect("/auth");

  const h = await headers();
  const cookie = h.get("cookie") ?? "";

  const url = new URL("/api/internal/messages/thread", origin);
  url.searchParams.set("username", username);

  const res = await fetch(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...(cookie ? { cookie } : {}),
    },
    cache: "no-store",
  });

  if (res.status === 401) redirect("/auth");
  if (res.status === 404) notFound();
  if (!res.ok) notFound();

  const data = (await res.json()) as {
    ok?: boolean;
    me?: { id?: string; username?: string | null };
    meUser?: ThreadMeUser;
    other?: ThreadOtherUser;
    messages?: ThreadMessage[];
  };

  if (!data.ok || !data.me?.id || !data.other?.id) notFound();

  const messages = Array.isArray(data.messages) ? data.messages : [];

  const lastReadIncoming = [...messages]
    .reverse()
    .find((m) => m.senderId === data.other!.id && m.recipientId === data.me!.id && m.readAt);
  const hasUnreadIncoming = messages.some(
    (m) => m.senderId === data.other!.id && m.recipientId === data.me!.id && !m.readAt,
  );
  const lastReadMessageId = hasUnreadIncoming ? (lastReadIncoming?.id ?? null) : null;

  const meUser: ThreadMeUser = data.meUser ?? { username: data.me.username ?? "", name: null, avatarUrl: null };
  const other = data.other;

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

        <Link
          href={`/u/${other.username}`}
          className="flex min-w-0 flex-1 items-center gap-3"
          aria-label="Open profile"
        >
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
        meId={data.me.id}
        meUser={meUser}
        other={other}
        lastReadMessageId={lastReadMessageId}
        messages={messages}
      />
    </main>
  );
}
