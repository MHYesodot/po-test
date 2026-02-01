import { toPublicMediaUrl } from "@/lib/mediaUrl";
import Link from "next/link";
import { getServerSession } from "next-auth";

import {
  addProjectComment,
  deleteProject,
  friendAction,
  toggleFollowUser,
  toggleProjectCommentReaction,
  toggleProjectLike,
} from "@/app/actions";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ReactionsWidget } from "@/components/ReactionsWidget";

import type { ReactionType } from "@prisma/client";

const COMMENT_REACTIONS = ["LIKE", "LOVE", "CELEBRATE", "SUPPORT", "INSIGHTFUL", "FUNNY"] as const;
const COMMENT_REACTION_META: Record<(typeof COMMENT_REACTIONS)[number], { emoji: string; label: string }> = {
  LIKE: { emoji: "👍", label: "Like" },
  LOVE: { emoji: "❤️", label: "Love" },
  CELEBRATE: { emoji: "🎉", label: "Celebrate" },
  SUPPORT: { emoji: "🙏", label: "Support" },
  INSIGHTFUL: { emoji: "💡", label: "Insightful" },
  FUNNY: { emoji: "😂", label: "Funny" },
};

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
        select: { id: true, reaction: true },
      },
      comments: {
        where: { parentId: null },
        take: 2,
        orderBy: { createdAt: "desc" },
        include: {
          author: { select: { username: true, name: true } },
          reactions: { where: { userId: me?.id ?? "" }, select: { reaction: true } },
          _count: { select: { reactions: true, replies: true } },
          replies: {
            take: 2,
            orderBy: { createdAt: "desc" },
            include: {
              author: { select: { username: true, name: true } },
              reactions: { where: { userId: me?.id ?? "" }, select: { reaction: true } },
              _count: { select: { reactions: true } },
            },
          },
        },
      },
      _count: { select: { likes: true, comments: true } },
    },
  });

  const projectIds = projects.map((p) => p.id);
  const reactionGroups = projectIds.length
    ? await prisma.projectLike.groupBy({
        by: ["projectId", "reaction"],
        where: { projectId: { in: projectIds } },
        _count: { _all: true },
      })
    : [];
  const reactionByProjectId = new Map<string, Array<{ reaction: ReactionType; count: number }>>();
  for (const g of reactionGroups) {
    const arr = reactionByProjectId.get(g.projectId) ?? [];
    arr.push({ reaction: g.reaction, count: Number(g._count._all ?? 0) });
    reactionByProjectId.set(g.projectId, arr);
  }

  const topLevelProjectCommentGroups = projectIds.length
    ? await prisma.projectComment.groupBy({
        by: ["projectId"],
        where: { projectId: { in: projectIds }, parentId: null },
        _count: { _all: true },
      })
    : [];
  const topLevelProjectCommentCountByProjectId = new Map<string, number>();
  for (const g of topLevelProjectCommentGroups) {
    topLevelProjectCommentCountByProjectId.set(g.projectId, Number(g._count._all ?? 0));
  }

  return (
    <main className="space-y-6">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h1 className="text-2xl font-semibold">
            {profile.name ?? profile.username}
          </h1>
          <p className="text-sm text-muted-foreground">
            @{profile.username}
          </p>
          {profile.headline ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {profile.headline}
            </p>
          ) : null}
          {profile.bio ? <p className="mt-3 whitespace-pre-wrap">{profile.bio}</p> : null}
          {profile.location ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Location: {profile.location}
            </p>
          ) : null}

          {(profile.websiteUrl || profile.githubUrl || profile.linkedinUrl) ? (
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              {profile.websiteUrl ? (
                <a className="ui-link" href={profile.websiteUrl} target="_blank" rel="noreferrer">
                  Website
                </a>
              ) : null}
              {profile.githubUrl ? (
                <a className="ui-link" href={profile.githubUrl} target="_blank" rel="noreferrer">
                  GitHub
                </a>
              ) : null}
              {profile.linkedinUrl ? (
                <a className="ui-link" href={profile.linkedinUrl} target="_blank" rel="noreferrer">
                  LinkedIn
                </a>
              ) : null}
            </div>
          ) : null}

          {profile.skills.length ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Skills: {profile.skills.join(", ")}
            </p>
          ) : null}

          {profile.interests.length ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Interests: {profile.interests.map((i) => i.topic.name).join(", ")}
            </p>
          ) : null}

          {profile.topicFollows.length ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Following: {profile.topicFollows.map((i) => i.topic.name).join(", ")}
            </p>
          ) : null}
        </div>

        {!me ? (
          <Link
            href="/auth"
            className="ui-btn ui-btn-primary"
          >
            Sign in to connect
          </Link>
        ) : isMe ? (
          <Link
            href="/settings/profile"
            className="ui-btn ui-btn-secondary"
          >
            Edit profile
          </Link>
        ) : (
          <div className="flex flex-col gap-2">
            <Link
              href={`/messages/${profile.username}`}
              className="ui-btn ui-btn-primary text-center"
            >
              Message
            </Link>

            <form action={toggleFollowUser}>
              <input type="hidden" name="targetUserId" value={profile.id} />
              <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
              <button className="ui-btn ui-btn-secondary">
                {isFollowing ? "Following" : "Follow"}
              </button>
            </form>

            {canRequest ? (
              <form action={friendAction}>
                <input type="hidden" name="targetUserId" value={profile.id} />
                <input type="hidden" name="action" value="request" />
                <button className="ui-btn ui-btn-primary">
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
            <button className="ui-btn ui-btn-primary">
              Accept request
            </button>
          </form>
        ) : me && !isMe && isPendingOutgoing ? (
          <span className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
            Request pending
          </span>
        ) : me && !isMe && isFriends ? (
          <span className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
            Friends
          </span>
        ) : me && !isMe && friendship ? (
          <span className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
            {friendship?.status ?? ""}
          </span>
        ) : null}
      </div>

      {friendUsers.length ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Friends</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            {friendUsers.map((u) => (
              <Link key={u.username} href={`/u/${u.username}`} className="ui-link">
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
              className="ui-btn ui-btn-secondary"
            >
              New project
            </Link>
          ) : null}
        </div>

        {projects.length === 0 ? (
          <p className="text-muted-foreground">No projects yet.</p>
        ) : (
          <div className="space-y-4">
            {projects.map((p) => (
              <article
                key={p.id}
                className="ui-card-padded"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-medium">{p.title}</h3>
                    {p.description ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                        {p.description}
                      </p>
                    ) : null}
                  </div>
                  <time className="text-xs text-muted-foreground">
                    {p.createdAt.toLocaleDateString()}
                  </time>
                </div>

                {isMe ? (
                  <div className="mt-2 flex items-center gap-3 text-sm">
                    <Link href={`/projects/${p.id}/edit`} className="ui-action">
                      Edit
                    </Link>
                    <form action={deleteProject}>
                      <input type="hidden" name="projectId" value={p.id} />
                      <button type="submit" className="ui-action">
                        Delete
                      </button>
                    </form>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  {p.liveUrl ? (
                    <a className="ui-link" href={p.liveUrl} target="_blank" rel="noreferrer">
                      Live demo
                    </a>
                  ) : null}
                  {p.repoUrl ? (
                    <a className="ui-link" href={p.repoUrl} target="_blank" rel="noreferrer">
                      Repo
                    </a>
                  ) : null}
                </div>

                {p.topics.length ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Topics: {p.topics.map((t) => t.topic.name).join(", ")}
                  </p>
                ) : null}

                {me ? (
                  <div className="mt-4">
                    <div className="flex items-center gap-4 text-sm">
                      <ReactionsWidget
                        targetType="project"
                        targetId={p.id}
                        returnTo={`/u/${profile.username}`}
                        myReaction={p.likes[0]?.reaction ?? null}
                        topReactions={(reactionByProjectId.get(p.id) ?? [])
                          .slice()
                          .sort((a, b) => b.count - a.count)
                          .map((x) => x.reaction)
                          .slice(0, 3)}
                        totalCount={p._count.likes}
                        toggleAction={toggleProjectLike}
                      />
                      <span className="text-muted-foreground">
                        Comments: {topLevelProjectCommentCountByProjectId.get(p.id) ?? 0}
                      </span>
                    </div>

                    <form action={addProjectComment} className="mt-3 flex gap-2">
                      <input type="hidden" name="projectId" value={p.id} />
                      <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
                      <input
                        name="content"
                        className="ui-input"
                        placeholder="Write a comment…"
                      />
                      <button
                        type="submit"
                        className="ui-btn ui-btn-primary"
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
                            <div key={c.id} className="rounded-md border border-border/60 bg-card p-2 text-sm">
                              <div>
                                <span className="font-medium">
                                  {c.author.name ?? c.author.username}
                                </span>
                                <span className="text-muted-foreground">: </span>
                                <span>{c.content}</span>
                              </div>

                              <div className="mt-2 flex items-center justify-between gap-3">
                                <form action={toggleProjectCommentReaction}>
                                  <input type="hidden" name="commentId" value={c.id} />
                                  <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
                                  <details className="relative inline-block">
                                    <summary className="ui-action list-none cursor-pointer text-xs">
                                      React {c._count?.reactions ? `(${c._count.reactions})` : ""}
                                    </summary>
                                    <div className="absolute left-0 top-full z-10 mt-2 rounded-lg border border-border/60 bg-card p-2 shadow-sm">
                                      <div className="flex items-center gap-1">
                                        {COMMENT_REACTIONS.map((k) => (
                                          <button
                                            key={k}
                                            type="submit"
                                            name="reaction"
                                            value={k}
                                            className="inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-muted"
                                            title={COMMENT_REACTION_META[k].label}
                                            aria-label={COMMENT_REACTION_META[k].label}
                                          >
                                            <span className="text-lg">{COMMENT_REACTION_META[k].emoji}</span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </details>
                                </form>

                                <details>
                                  <summary className="ui-action list-none cursor-pointer text-xs">Reply</summary>
                                  <form action={addProjectComment} className="mt-2 flex gap-2">
                                    <input type="hidden" name="projectId" value={p.id} />
                                    <input type="hidden" name="parentCommentId" value={c.id} />
                                    <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
                                    <input name="content" className="ui-input" placeholder="Write a reply…" />
                                    <button type="submit" className="ui-btn ui-btn-primary">Send</button>
                                  </form>
                                </details>
                              </div>

                              {c.replies?.length ? (
                                <div className="mt-2 space-y-2 border-l border-border/60 pl-3">
                                  {c.replies
                                    .slice()
                                    .reverse()
                                    .map((r) => (
                                      <div key={r.id} className="text-sm">
                                        <div>
                                          <span className="font-medium">{r.author.name ?? r.author.username}</span>
                                          <span className="text-muted-foreground">: </span>
                                          <span>{r.content}</span>
                                        </div>
                                        <div className="mt-1">
                                          <form action={toggleProjectCommentReaction}>
                                            <input type="hidden" name="commentId" value={r.id} />
                                            <input type="hidden" name="returnTo" value={`/u/${profile.username}`} />
                                            <details className="relative inline-block">
                                              <summary className="ui-action list-none cursor-pointer text-xs">
                                                React {r._count?.reactions ? `(${r._count.reactions})` : ""}
                                              </summary>
                                              <div className="absolute left-0 top-full z-10 mt-2 rounded-lg border border-border/60 bg-card p-2 shadow-sm">
                                                <div className="flex items-center gap-1">
                                                  {COMMENT_REACTIONS.map((k) => (
                                                    <button
                                                      key={k}
                                                      type="submit"
                                                      name="reaction"
                                                      value={k}
                                                      className="inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-muted"
                                                      title={COMMENT_REACTION_META[k].label}
                                                      aria-label={COMMENT_REACTION_META[k].label}
                                                    >
                                                      <span className="text-lg">{COMMENT_REACTION_META[k].emoji}</span>
                                                    </button>
                                                  ))}
                                                </div>
                                              </div>
                                            </details>
                                          </form>
                                        </div>
                                      </div>
                                    ))}
                                </div>
                              ) : null}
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
                      src={toPublicMediaUrl(p.coverImageUrl) ?? p.coverImageUrl}
                      alt="Project cover"
                      className="w-full rounded-md border border-border object-cover"
                    />
                  </div>
                ) : null}

                {p.imageUrls.length ? (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {p.imageUrls.map((url) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={url}
                        src={toPublicMediaUrl(url) ?? url}
                        alt="Project image"
                        className="w-full rounded-md border border-border object-cover"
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
