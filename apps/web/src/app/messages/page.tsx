import { getServerSession } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { MessagesInbox } from "@/components/MessagesInbox";
import { RealtimeRefreshOnEvents } from "@/components/RealtimeRefreshOnEvents";

async function getPublicOriginFromRequest(): Promise<string | null> {
  const h = await headers();
  const forwardedHost = h.get("x-forwarded-host") ?? h.get("host");
  if (!forwardedHost) return null;
  const forwardedProto = h.get("x-forwarded-proto") ?? "https";
  return `${forwardedProto}://${forwardedHost}`;
}

export default async function MessagesPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const origin = (await getPublicOriginFromRequest()) ?? process.env.NEXTAUTH_URL ?? null;
  if (!origin) redirect("/auth");

  const h = await headers();
  const cookie = h.get("cookie") ?? "";

  const res = await fetch(new URL("/api/internal/messages/inbox", origin), {
    method: "GET",
    headers: {
      accept: "application/json",
      ...(cookie ? { cookie } : {}),
    },
    cache: "no-store",
  });

  if (res.status === 401) redirect("/auth");
  if (!res.ok) {
    return (
      <>
        <RealtimeRefreshOnEvents events={["dm:new"]} />
        <MessagesInbox meUsername={""} threads={[]} />
      </>
    );
  }

  const data = (await res.json()) as {
    ok?: boolean;
    me?: { username?: string };
    threads?: Array<{ other: { username: string; name: string | null; avatarUrl: string | null }; content: string; createdAt: string }>;
  };

  const meUsername = String(data.me?.username ?? "");
  const threads = Array.isArray(data.threads) ? data.threads : [];

  return (
    <>
      <RealtimeRefreshOnEvents events={["dm:new"]} />
      <MessagesInbox
        meUsername={meUsername}
        threads={threads}
      />
    </>
  );
}
