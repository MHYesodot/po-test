import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { friendAction, toggleFollowUser } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function FriendsPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");

  const q = (await searchParams)?.q?.trim() ?? "";

  const accepted = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: me.id }, { addresseeId: me.id }],
    },
    select: {
      requesterId: true,
      addresseeId: true,
      requester: { select: { username: true, name: true } },
      addressee: { select: { username: true, name: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const myFriends: Array<{ username: string; name: string | null }> = [];
  for (const f of accepted as Array<{
    requesterId: string;
    addresseeId: string;
    requester: { username: string; name: string | null };
    addressee: { username: string; name: string | null };
  }>) {
    const u = f.requesterId === me.id ? f.addressee : f.requester;
    if (u.username !== me.username) myFriends.push(u);
  }

  const incoming = await prisma.friendship.findMany({
    where: { status: "PENDING", addresseeId: me.id },
    select: { id: true, requesterId: true, requester: { select: { id: true, username: true, name: true } } },
    orderBy: { updatedAt: "desc" },
  });

  const outgoing = await prisma.friendship.findMany({
    where: { status: "PENDING", requesterId: me.id },
    select: { id: true, addresseeId: true, addressee: { select: { id: true, username: true, name: true } } },
    orderBy: { updatedAt: "desc" },
  });

  const results = q
    ? await prisma.user.findMany({
        where: {
          AND: [
            { id: { not: me.id } },
            {
              OR: [
                { username: { contains: q, mode: "insensitive" } },
                { name: { contains: q, mode: "insensitive" } },
              ],
            },
          ],
        },
        select: { id: true, username: true, name: true },
        take: 20,
      })
    : [];

  const candidateIds: string[] = [];
  for (const r of results as Array<{ id: string }>) candidateIds.push(r.id);
  const candidateFriendships =
    candidateIds.length > 0
      ? await prisma.friendship.findMany({
          where: {
            OR: [
              { requesterId: me.id, addresseeId: { in: candidateIds } },
              { addresseeId: me.id, requesterId: { in: candidateIds } },
            ],
          },
          select: { requesterId: true, addresseeId: true, status: true },
        })
      : [];

  const friendshipByOtherId = new Map<string, "PENDING" | "ACCEPTED" | "REJECTED">();
  for (const f of candidateFriendships) {
    const otherId = f.requesterId === me.id ? f.addresseeId : f.requesterId;
    friendshipByOtherId.set(otherId, f.status);
  }

  const following =
    candidateIds.length > 0
      ? await prisma.userFollow.findMany({
          where: { followerId: me.id, followingId: { in: candidateIds } },
          select: { followingId: true },
        })
      : [];
  const followingSet = new Set<string>();
  for (const f of following as Array<{ followingId: string }>) followingSet.add(f.followingId);

  return (
    <main className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Friends</h1>
        <Link href={`/u/${me.username}`} className="text-sm underline">
          Back to profile
        </Link>
      </div>

      {incoming.length ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Incoming requests</h2>
          <div className="space-y-2">
            {(incoming as Array<{ id: string; requesterId: string; requester: { username: string; name: string | null } }>).map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-md border border-black/[.08] p-3 text-sm dark:border-white/[.145]">
                <Link className="underline" href={`/u/${r.requester.username}`}>
                  {r.requester.name ?? r.requester.username}
                </Link>
                <form action={friendAction}>
                  <input type="hidden" name="targetUserId" value={r.requesterId} />
                  <input type="hidden" name="action" value="accept" />
                  <button className="rounded-md bg-foreground px-3 py-2 text-sm text-background">
                    Accept
                  </button>
                </form>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {outgoing.length ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Outgoing requests</h2>
          <div className="space-y-2">
            {(outgoing as Array<{ id: string; addresseeId: string; addressee: { username: string; name: string | null } }>).map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-md border border-black/[.08] p-3 text-sm dark:border-white/[.145]">
                <Link className="underline" href={`/u/${r.addressee.username}`}>
                  {r.addressee.name ?? r.addressee.username}
                </Link>
                <span className="text-zinc-600 dark:text-zinc-400">Pending</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">All friends</h2>
        {myFriends.length ? (
          <div className="flex flex-wrap gap-2 text-sm">
            {(myFriends as Array<{ username: string; name: string | null }>).map((u) => (
              <Link key={u.username} href={`/u/${u.username}`} className="underline">
                {u.name ?? u.username}
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-zinc-600 dark:text-zinc-400">No friends yet.</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Find new friends</h2>
        <form method="get" className="flex gap-2">
          <input
            name="q"
            defaultValue={q}
            className="w-full rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
            placeholder="Search by username or name…"
          />
          <button className="rounded-md bg-foreground px-4 py-2 text-sm text-background">
            Search
          </button>
        </form>

        {q && results.length === 0 ? (
          <p className="text-zinc-600 dark:text-zinc-400">No results.</p>
        ) : null}

        {results.length ? (
          <div className="space-y-2">
            {(results as Array<{ id: string; username: string; name: string | null }>).map((u) => {
              const status = friendshipByOtherId.get(u.id);
              const isFollowing = followingSet.has(u.id);

              return (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-black/[.08] p-3 text-sm dark:border-white/[.145]"
                >
                  <Link className="underline" href={`/u/${u.username}`}>
                    {u.name ?? u.username}
                  </Link>

                  <div className="flex items-center gap-2">
                    {status === "ACCEPTED" ? (
                      <span className="text-zinc-600 dark:text-zinc-400">Friends</span>
                    ) : status === "PENDING" ? (
                      <span className="text-zinc-600 dark:text-zinc-400">Pending</span>
                    ) : (
                      <form action={friendAction}>
                        <input type="hidden" name="targetUserId" value={u.id} />
                        <input type="hidden" name="action" value="request" />
                        <button className="rounded-md bg-foreground px-3 py-2 text-sm text-background">
                          Add friend
                        </button>
                      </form>
                    )}

                    <form action={toggleFollowUser}>
                      <input type="hidden" name="targetUserId" value={u.id} />
                      <input type="hidden" name="returnTo" value={`/friends?q=${encodeURIComponent(q)}`} />
                      <button className="rounded-md border border-black/[.08] px-3 py-2 text-sm dark:border-white/[.145]">
                        {isFollowing ? "Following" : "Follow"}
                      </button>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>
    </main>
  );
}
