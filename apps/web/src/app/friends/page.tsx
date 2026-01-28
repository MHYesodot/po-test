import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { friendAction, toggleFollowUser } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function FriendAvatar({
  name,
  username,
  avatarUrl,
}: {
  name: string | null;
  username: string;
  avatarUrl: string | null;
}) {
  const label = name ?? username;
  if (avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatarUrl} alt={label} className="h-10 w-10 rounded-full object-cover" />;
  }

  return (
    <div
      className="flex h-10 w-10 items-center justify-center rounded-full border border-border/60 bg-muted text-muted-foreground"
      aria-label={label}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M20 21a8 8 0 1 0-16 0" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
      </svg>
    </div>
  );
}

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
      requester: { select: { username: true, name: true, avatarUrl: true } },
      addressee: { select: { username: true, name: true, avatarUrl: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const myFriends: Array<{ username: string; name: string | null; avatarUrl: string | null }> = [];
  for (const f of accepted as Array<{
    requesterId: string;
    addresseeId: string;
    requester: { username: string; name: string | null; avatarUrl: string | null };
    addressee: { username: string; name: string | null; avatarUrl: string | null };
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
              <div key={r.id} className="flex items-center justify-between rounded-md border border-border/60 bg-card p-3 text-sm">
                <Link className="underline" href={`/u/${r.requester.username}`}>
                  {r.requester.name ?? r.requester.username}
                </Link>
                <form action={friendAction}>
                  <input type="hidden" name="targetUserId" value={r.requesterId} />
                  <input type="hidden" name="action" value="accept" />
                  <button className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90">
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
              <div key={r.id} className="flex items-center justify-between rounded-md border border-border/60 bg-card p-3 text-sm">
                <Link className="underline" href={`/u/${r.addressee.username}`}>
                  {r.addressee.name ?? r.addressee.username}
                </Link>
                <span className="text-muted-foreground">Pending</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">All friends</h2>
        {myFriends.length ? (
          <div className="flex flex-wrap gap-2">
            {(myFriends as Array<{ username: string; name: string | null; avatarUrl: string | null }>).map((u) => (
              <Link
                key={u.username}
                href={`/u/${u.username}`}
                className="rounded-full ring-offset-background transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label={u.name ?? u.username}
                title={u.name ?? u.username}
              >
                <FriendAvatar name={u.name} username={u.username} avatarUrl={u.avatarUrl} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">No friends yet.</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Find new friends</h2>
        <form method="get" className="flex gap-2">
          <input
            name="q"
            defaultValue={q}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            placeholder="Search by username or name…"
          />
          <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90">
            Search
          </button>
        </form>

        {q && results.length === 0 ? <p className="text-muted-foreground">No results.</p> : null}

        {results.length ? (
          <div className="space-y-2">
            {(results as Array<{ id: string; username: string; name: string | null }>).map((u) => {
              const status = friendshipByOtherId.get(u.id);
              const isFollowing = followingSet.has(u.id);

              return (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-card p-3 text-sm"
                >
                  <Link className="underline" href={`/u/${u.username}`}>
                    {u.name ?? u.username}
                  </Link>

                  <div className="flex items-center gap-2">
                    {status === "ACCEPTED" ? (
                      <span className="text-muted-foreground">Friends</span>
                    ) : status === "PENDING" ? (
                      <span className="text-muted-foreground">Pending</span>
                    ) : (
                      <form action={friendAction}>
                        <input type="hidden" name="targetUserId" value={u.id} />
                        <input type="hidden" name="action" value="request" />
                        <button className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90">
                          Add friend
                        </button>
                      </form>
                    )}

                    <form action={toggleFollowUser}>
                      <input type="hidden" name="targetUserId" value={u.id} />
                      <input type="hidden" name="returnTo" value={`/friends?q=${encodeURIComponent(q)}`} />
                      <button className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted">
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
