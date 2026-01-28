import Link from "next/link";
import { getServerSession } from "next-auth";

import { toggleSpaceFollow, toggleSpaceMembership } from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function SpacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const space = await prisma.space.findUnique({
    where: { slug },
    include: {
      owner: { select: { id: true, username: true, name: true } },
      members: {
        include: { user: { select: { id: true, username: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 24,
      },
      follows: {
        include: { user: { select: { id: true, username: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 24,
      },
      _count: { select: { members: true, follows: true } },
    },
  });

  if (!space) {
    return (
      <main>
        <p>Not found.</p>
      </main>
    );
  }

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  const me = email
    ? await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } })
    : null;

  const myMembership = me
    ? await prisma.spaceMember.findFirst({
        where: { spaceId: space.id, userId: me.id },
        select: { id: true, role: true },
      })
    : null;

  const isFollowing = me
    ? Boolean(
        await prisma.spaceFollow.findFirst({
          where: { spaceId: space.id, userId: me.id },
          select: { id: true },
        }),
      )
    : false;

  const isOwner = myMembership?.role === "OWNER";

  return (
    <main className="space-y-6">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h1 className="text-2xl font-semibold">{space.name}</h1>
          <p className="text-sm text-muted-foreground">
            {space.type === "GROUP" ? "Group" : "Official page"} · owned by{" "}
            <Link className="underline" href={`/u/${space.owner.username}`}>
              {space.owner.name ?? space.owner.username}
            </Link>
          </p>
          {space.description ? <p className="mt-3 whitespace-pre-wrap">{space.description}</p> : null}
        </div>

        <div className="flex flex-col items-end gap-2">
          <Link href="/" className="text-sm underline">
            Back
          </Link>

          {me ? (
            space.type === "GROUP" ? (
              <form action={toggleSpaceMembership}>
                <input type="hidden" name="slug" value={space.slug} />
                <input type="hidden" name="returnTo" value={`/spaces/${space.slug}`} />
                <button className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90">
                  {myMembership ? "Leave group" : "Join group"}
                </button>
              </form>
            ) : (
              <form action={toggleSpaceFollow}>
                <input type="hidden" name="slug" value={space.slug} />
                <input type="hidden" name="returnTo" value={`/spaces/${space.slug}`} />
                <button className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90">
                  {isFollowing ? "Unfollow" : "Follow"}
                </button>
              </form>
            )
          ) : (
            <Link
              href="/auth"
              className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Sign in
            </Link>
          )}

          {isOwner ? (
            <Link
              href={`/spaces/${space.slug}/manage`}
              className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
            >
              Manage
            </Link>
          ) : null}
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          {space.type === "GROUP" ? "Members" : "Admins / editors"}
          <span className="text-sm font-normal text-muted-foreground">
            {" "}({space._count.members})
          </span>
        </h2>

        {space.members.length ? (
          <div className="flex flex-wrap gap-2 text-sm">
            {(space.members as Array<{ id: string; user: { username: string; name: string | null } }>).map((m) => (
              <Link key={m.id} href={`/u/${m.user.username}`} className="underline">
                {m.user.name ?? m.user.username}
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">No members yet.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          Followers
          <span className="text-sm font-normal text-muted-foreground"> ({space._count.follows})</span>
        </h2>

        {space.follows.length ? (
          <div className="flex flex-wrap gap-2 text-sm">
            {(space.follows as Array<{ id: string; user: { username: string; name: string | null } }>).map((f) => (
              <Link key={f.id} href={`/u/${f.user.username}`} className="underline">
                {f.user.name ?? f.user.username}
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">No followers yet.</p>
        )}
      </section>
    </main>
  );
}
