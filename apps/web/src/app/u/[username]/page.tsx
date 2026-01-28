import Link from "next/link";
import { getServerSession } from "next-auth";

import {
  addProjectComment,
  deleteProject,
  friendAction,
  toggleFollowUser,
  toggleProjectLike,
} from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;

  const profile = await prisma.user.findUnique({
    where: { username },
    include: {
      interests: { include: { topic: { select: { name: true } } } },
      topicFollows: { include: { topic: { select: { name: true } } } },
    },
  });

  if (!profile) {
    return (
      <main>
        <p>User not found.</p>
      </main>
    );
  }

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  const me = email
    ? await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } })
    : null;

  const isMe = me?.id === profile.id;

  const isFollowing =
    me && !isMe
      ? Boolean(
          await prisma.userFollow.findFirst({
            where: { followerId: me.id, followingId: profile.id },
            select: { id: true },
          }),
        )
      : false;

  const friendship = me
    ? await prisma.friendship.findFirst({
        where: {
          OR: [
            { requesterId: me.id, addresseeId: profile.id },
            { requesterId: profile.id, addresseeId: me.id },
          ],
        },
        select: { requesterId: true, addresseeId: true, status: true },
      })
    : null;

  const canRequest = me && !isMe && !friendship;
  const canAccept =
    me &&
    !isMe &&
    friendship?.status === "PENDING" &&
    friendship.addresseeId === me.id;
  const isPendingOutgoing =
    me &&
    !isMe &&
    friendship?.status === "PENDING" &&
    friendship.requesterId === me.id;
  const isFriends = me && !isMe && friendship?.status === "ACCEPTED";

  const friends = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: profile.id }, { addresseeId: profile.id }],
    },
    select: {
      requesterId: true,
      addresseeId: true,
      requester: { select: { username: true, name: true } },
      addressee: { select: { username: true, name: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 24,
  });

  const friendUsers = friends
    .map((f) => (f.requesterId === profile.id ? f.addressee : f.requester))
    .filter((u) => u.username !== profile.username);

  const projects = await prisma.project.findMany({
    where: {
      ownerId: profile.id,
      OR: isMe
        ? undefined
        : me
          ? [
              { visibility: "PUBLIC" },
              { visibility: "PUBLIC_EXCEPT", visibilityExclusions: { none: { userId: me.id } } },
              ...(isFriends ? [{ visibility: "FRIENDS" } as const] : []),
            ]
          : [{ visibility: "PUBLIC" }, { visibility: "PUBLIC_EXCEPT" }],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      liveUrl: true,
      repoUrl: true,
      coverImageUrl: true,
      imageUrls: true,
      createdAt: true,
      visibility: true,
      topics: { select: { topic: { select: { name: true } } } },
      likes: {
        where: { userId: me?.id ?? "" },
        select: { id: true },
      },
      comments: {
        take: 2,
        orderBy: { createdAt: "desc" },
        include: { author: { select: { username: true, name: true } } },
      },
      _count: { select: { likes: true, comments: true } },
    },
  });

  return (
    <main className="space-y-6">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h1 className="text-2xl font-semibold">
            {profile.name ?? profile.username}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            @{profile.username}
          </p>
          {profile.headline ? (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {profile.headline}
            </p>
          ) : null}
          {profile.bio ? <p className="mt-3 whitespace-pre-wrap">{profile.bio}</p> : null}
          {profile.location ? (
            <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
              Location: {profile.location}
            </p>
          ) : null}

          {(profile.websiteUrl || profile.githubUrl || profile.linkedinUrl) ? (
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              {profile.websiteUrl ? (
                <a className="underline" href={profile.websiteUrl} target="_blank" rel="noreferrer">
                  Website
                </a>
              ) : null}
              {profile.githubUrl ? (
                <a className="underline" href={profile.githubUrl} target="_blank" rel="noreferrer">
                  GitHub
                </a>
              ) : null}
              {profile.linkedinUrl ? (
                <a className="underline" href={profile.linkedinUrl} target="_blank" rel="noreferrer">
                  LinkedIn
                </a>
              ) : null}
            </div>
          ) : null}

          {profile.skills.length ? (
            <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
              Skills: {profile.skills.join(", ")}
            </p>
          ) : null}

          {profile.interests.length ? (
            <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
              Interests: {profile.interests.map((i) => i.topic.name).join(", ")}
            </p>
          ) : null}

          {profile.topicFollows.length ? (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Following: {profile.topicFollows.map((i) => i.topic.name).join(", ")}
            </p>
          ) : null}
        </div>

        {!me ? (
          <Link
            href="/auth"
            className="rounded-md bg-foreground px-3 py-2 text-sm text-background"
          >
            Sign in to connect
          </Link>
        ) : isMe ? (
          <Link
            href="/settings/profile"
            className="rounded-md border border-black/[.08] px-3 py-2 text-sm dark:border-white/[.145]"
          >
            Edit profile
          </Link>
        ) : (
          <div className="flex flex-col gap-2">
            <Link
              href={`/messages/${profile.username}`}
              className="rounded-md bg-foreground px-3 py-2 text-center text-sm text-background"
            >
              Message
            </Link>

            <form action={toggleFollowUser}>
              <input type="hidden" name="targetUserId" value={profile.id} />
              <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
              <button className="rounded-md border border-black/[.08] px-3 py-2 text-sm dark:border-white/[.145]">
                {isFollowing ? "Following" : "Follow"}
              </button>
            </form>

            {canRequest ? (
              <form action={friendAction}>
                <input type="hidden" name="targetUserId" value={profile.id} />
                <input type="hidden" name="action" value="request" />
                <button className="rounded-md bg-foreground px-3 py-2 text-sm text-background">
                  Add friend
                </button>
              </form>
            ) : null}
          </div>
        )}

        {me && !isMe && !canRequest && canAccept ? (
          <form action={friendAction}>
            <input type="hidden" name="targetUserId" value={profile.id} />
            <input type="hidden" name="action" value="accept" />
            <button className="rounded-md bg-foreground px-3 py-2 text-sm text-background">
              Accept request
            </button>
          </form>
        ) : me && !isMe && isPendingOutgoing ? (
          <span className="rounded-md border border-black/[.08] px-3 py-2 text-sm dark:border-white/[.145]">
            Request pending
          </span>
        ) : me && !isMe && isFriends ? (
          <span className="rounded-md border border-black/[.08] px-3 py-2 text-sm dark:border-white/[.145]">
            Friends
          </span>
        ) : me && !isMe && friendship ? (
          <span className="rounded-md border border-black/[.08] px-3 py-2 text-sm dark:border-white/[.145]">
            {friendship?.status ?? ""}
          </span>
        ) : null}
      </div>

      {friendUsers.length ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Friends</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            {friendUsers.map((u) => (
              <Link key={u.username} href={`/u/${u.username}`} className="underline">
                {u.name ?? u.username}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Projects</h2>
          {isMe ? (
            <Link
              href="/projects/new"
              className="rounded-md border border-black/[.08] px-3 py-2 text-sm transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-white/[.08]"
            >
              New project
            </Link>
          ) : null}
        </div>

        {projects.length === 0 ? (
          <p className="text-zinc-600 dark:text-zinc-400">No projects yet.</p>
        ) : (
          <div className="space-y-4">
            {projects.map((p) => (
              <article
                key={p.id}
                className="rounded-lg border border-black/[.08] p-4 dark:border-white/[.145]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-medium">{p.title}</h3>
                    {p.description ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-400">
                        {p.description}
                      </p>
                    ) : null}
                  </div>
                  <time className="text-xs text-zinc-600 dark:text-zinc-400">
                    {p.createdAt.toLocaleDateString()}
                  </time>
                </div>

                {isMe ? (
                  <div className="mt-2 flex items-center gap-3 text-sm">
                    <Link href={`/projects/${p.id}/edit`} className="underline">
                      Edit
                    </Link>
                    <form action={deleteProject}>
                      <input type="hidden" name="projectId" value={p.id} />
                      <button type="submit" className="underline">
                        Delete
                      </button>
                    </form>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  {p.liveUrl ? (
                    <a className="underline" href={p.liveUrl} target="_blank" rel="noreferrer">
                      Live demo
                    </a>
                  ) : null}
                  {p.repoUrl ? (
                    <a className="underline" href={p.repoUrl} target="_blank" rel="noreferrer">
                      Repo
                    </a>
                  ) : null}
                </div>

                {p.topics.length ? (
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                    Topics: {p.topics.map((t) => t.topic.name).join(", ")}
                  </p>
                ) : null}

                {me ? (
                  <div className="mt-4">
                    <div className="flex items-center gap-4 text-sm">
                      <form action={toggleProjectLike}>
                        <input type="hidden" name="projectId" value={p.id} />
                        <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
                        <button type="submit" className="underline">
                          {p.likes.length ? "Unlike" : "Like"} ({p._count.likes})
                        </button>
                      </form>
                      <span className="text-zinc-600 dark:text-zinc-400">
                        Comments: {p._count.comments}
                      </span>
                    </div>

                    <form action={addProjectComment} className="mt-3 flex gap-2">
                      <input type="hidden" name="projectId" value={p.id} />
                      <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
                      <input
                        name="content"
                        className="w-full rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
                        placeholder="Write a comment…"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-foreground px-3 py-2 text-sm text-background"
                      >
                        Send
                      </button>
                    </form>

                    {p.comments.length ? (
                      <div className="mt-3 space-y-2">
                        {p.comments
                          .slice()
                          .reverse()
                          .map((c) => (
                            <div key={c.id} className="text-sm">
                              <span className="font-medium">
                                {c.author.name ?? c.author.username}
                              </span>
                              <span className="text-zinc-600 dark:text-zinc-400">: </span>
                              <span>{c.content}</span>
                            </div>
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {p.coverImageUrl ? (
                  <div className="mt-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.coverImageUrl}
                      alt="Project cover"
                      className="w-full rounded-md border border-black/[.08] object-cover dark:border-white/[.145]"
                    />
                  </div>
                ) : null}

                {p.imageUrls.length ? (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {p.imageUrls.map((url) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={url}
                        src={url}
                        alt="Project image"
                        className="w-full rounded-md border border-black/[.08] object-cover dark:border-white/[.145]"
                      />
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
