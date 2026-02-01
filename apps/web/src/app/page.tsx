import Link from "next/link";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { graph } from "@/lib/graph";
import { formatTimeAgo } from "@/lib/time";
import {
  addPostComment,
  createPost,
  deletePost,
  repostPost,
  sharePost,
  toggleFollowUser,
  togglePostCommentReaction,
  togglePostLike,
} from "@/app/actions";
import { Avatar } from "@/components/Avatar";
import { CreatePostWidget } from "@/components/CreatePostWidget";
import { PostFooter } from "@/components/PostFooter";
import { toPublicMediaUrl } from "@/lib/mediaUrl";
import { RealtimeRefreshOnEvents } from "@/components/RealtimeRefreshOnEvents";

import type { ReactionType } from "@prisma/client";

export default async function Home() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;

  if (!email) {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-10">
        <h1 className="text-2xl font-semibold">Portfolio Network</h1>
        <p className="text-muted-foreground">
          Create a profile, share your projects, and post updates.
        </p>

        <div className="pt-2">
          <Link href="/auth" className="ui-btn ui-btn-primary">
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  const me = await prisma.user.findUnique({ where: { email } });
  if (!me) {
    return (
      <main>
        <p>Account not found.</p>
      </main>
    );
  }

  await graph.logEvent({ userId: me.id, type: "VIEW_FEED" });

  const recommendedIds = await graph.recommendPostIds(me.id, 25);
  const recommendedSet = new Set(recommendedIds);

  const friendships = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: me.id }, { addresseeId: me.id }],
    },
    select: { requesterId: true, addresseeId: true },
  });

  const friendIds = friendships.map((f) =>
    f.requesterId === me.id ? f.addresseeId : f.requesterId,
  );

  const allowedAuthorIds = [me.id, ...friendIds];

  const following = await prisma.userFollow.findMany({
    where: { followerId: me.id },
    select: { followingId: true },
  });
  const followingIds = following.map((f) => f.followingId);

  const myTopics = await prisma.user.findUnique({
    where: { id: me.id },
    select: {
      interests: { select: { topic: { select: { slug: true } } } },
      topicFollows: { select: { topic: { select: { slug: true } } } },
    },
  });

  const interestSlugs = new Set(myTopics?.interests.map((i) => i.topic.slug) ?? []);
  const followTopicSlugs = new Set(myTopics?.topicFollows.map((i) => i.topic.slug) ?? []);

  const recentPostLikes = await prisma.postLike.findMany({
    where: { userId: me.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      post: {
        select: {
          topics: { select: { topic: { select: { slug: true } } } },
        },
      },
    },
  });

  const recentPostComments = await prisma.postComment.findMany({
    where: { authorId: me.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      post: {
        select: {
          topics: { select: { topic: { select: { slug: true } } } },
        },
      },
    },
  });

  const activityCounts = new Map<string, number>();
  for (const x of [...recentPostLikes, ...recentPostComments]) {
    for (const t of x.post.topics) {
      activityCounts.set(t.topic.slug, (activityCounts.get(t.topic.slug) ?? 0) + 1);
    }
  }
  const activityTopSlugs = new Set(
    Array.from(activityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([slug]) => slug),
  );

  const now = new Date();

  const rawPosts = await prisma.post.findMany({
    where: {
      createdAt: { lte: now },
      OR: [
        { authorId: me.id, visibility: "PRIVATE" },
        { authorId: { in: allowedAuthorIds }, visibility: "FRIENDS" },
        { visibility: "PUBLIC" },
        { visibility: "PUBLIC_EXCEPT", visibilityExclusions: { none: { userId: me.id } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
      project: { select: { id: true, title: true, ownerId: true } },
      repostOf: {
        include: {
          author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
          project: { select: { id: true, title: true, ownerId: true } },
          topics: { include: { topic: { select: { name: true, slug: true } } } },
        },
      },
      topics: { include: { topic: { select: { name: true, slug: true } } } },
      likes: { where: { userId: me.id }, select: { id: true, reaction: true } },
      comments: {
        where: { parentId: null },
        take: 3,
        orderBy: { createdAt: "desc" },
        include: {
          author: { select: { username: true, name: true } },
          _count: { select: { reactions: true, replies: true } },
        },
      },
      _count: { select: { likes: true, comments: true } },
    },
  });

  type FeedPost = (typeof rawPosts)[number];

  const friendSet = new Set(friendIds);
  const followingSet = new Set(followingIds);

  const posts = rawPosts
    .map((p) => {
      const topicSlugs = p.topics.map((t) => t.topic.slug);
      const interestMatches = topicSlugs.filter((s) => interestSlugs.has(s)).length;
      const followMatches = topicSlugs.filter((s) => followTopicSlugs.has(s)).length;
      const activityMatches = topicSlugs.filter((s) => activityTopSlugs.has(s)).length;

      const score =
        (friendSet.has(p.authorId) ? 100 : 0) +
        (followingSet.has(p.authorId) ? 50 : 0) +
        interestMatches * 30 +
        followMatches * 20 +
        activityMatches * 10 +
        (recommendedSet.has(p.id) ? 60 : 0);

      return { post: p, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.post.createdAt.getTime() - a.post.createdAt.getTime();
    })
    .slice(0, 50)
    .map((x) => x.post);

  const missingRecommended = recommendedIds.filter((id) => !posts.some((p) => p.id === id)).slice(0, 15);
  const extraRecommended =
    missingRecommended.length > 0
      ? await prisma.post.findMany({
          where: {
            id: { in: missingRecommended },
            createdAt: { lte: now },
            OR: [
              { authorId: me.id, visibility: "PRIVATE" },
              { authorId: { in: allowedAuthorIds }, visibility: "FRIENDS" },
              { visibility: "PUBLIC" },
              { visibility: "PUBLIC_EXCEPT", visibilityExclusions: { none: { userId: me.id } } },
            ],
          },
          include: {
            author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
            project: { select: { id: true, title: true, ownerId: true } },
            repostOf: {
              include: {
                author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
                project: { select: { id: true, title: true, ownerId: true } },
                topics: { include: { topic: { select: { name: true, slug: true } } } },
              },
            },
            topics: { include: { topic: { select: { name: true, slug: true } } } },
            likes: { where: { userId: me.id }, select: { id: true, reaction: true } },
            comments: {
              where: { parentId: null },
              take: 3,
              orderBy: { createdAt: "desc" },
              include: {
                author: { select: { username: true, name: true } },
                _count: { select: { reactions: true, replies: true } },
              },
            },
            _count: { select: { likes: true, comments: true } },
          },
        })
      : [];

  const extraById = new Map(extraRecommended.map((p) => [p.id, p] as const));
  const recommendedOrdered: FeedPost[] = recommendedIds
    .map((id): FeedPost | undefined => extraById.get(id) ?? posts.find((p) => p.id === id))
    .filter((p): p is FeedPost => Boolean(p));

  const merged: FeedPost[] = [
    ...recommendedOrdered,
    ...posts.filter((p) => !recommendedSet.has(p.id)),
  ].slice(0, 50);

  const postIds = merged.map((p) => p.id);
  const reactionGroups = postIds.length
    ? await prisma.postLike.groupBy({
        by: ["postId", "reaction"],
        where: { postId: { in: postIds } },
        _count: { _all: true },
      })
    : [];
  const reactionByPostId = new Map<string, Array<{ reaction: ReactionType; count: number }>>();
  for (const g of reactionGroups) {
    const arr = reactionByPostId.get(g.postId) ?? [];
    arr.push({ reaction: g.reaction, count: Number(g._count._all ?? 0) });
    reactionByPostId.set(g.postId, arr);
  }

  const topLevelCommentGroups = postIds.length
    ? await prisma.postComment.groupBy({
        by: ["postId"],
        where: { postId: { in: postIds }, parentId: null },
        _count: { _all: true },
      })
    : [];
  const topLevelCommentCountByPostId = new Map<string, number>();
  for (const g of topLevelCommentGroups) {
    topLevelCommentCountByPostId.set(g.postId, Number(g._count._all ?? 0));
  }

  return (
    <main className="space-y-6">
      <RealtimeRefreshOnEvents events={["feed:new-post"]} />
      <div className="hidden sm:block">
        <CreatePostWidget
          me={{ username: me.username, name: me.name, avatarUrl: me.avatarUrl }}
          createPostAction={createPost}
        />
      </div>

      {merged.length === 0 ? (
        <p className="text-muted-foreground">No posts yet.</p>
      ) : (
        <div className="space-y-4">
          {merged.map((p) => (
            <article
              key={p.id}
              id={`post-${p.id}`}
              className="ui-card-padded"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Avatar user={p.author} />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <Link href={`/u/${p.author.username}`} className="font-medium hover:underline">
                        {p.author.name ?? p.author.username}
                      </Link>
                      <span className="text-sm text-muted-foreground">@{p.author.username}</span>

                      {p.authorId !== me.id ? (
                        <form action={toggleFollowUser} className="ml-1">
                          <input type="hidden" name="targetUserId" value={p.authorId} />
                          <input type="hidden" name="returnTo" value="/" />
                          <button type="submit" className="ui-action text-sm">
                            {followingSet.has(p.authorId) ? (
                              <>
                                <span aria-hidden="true" className="mr-1">
                                  ✓
                                </span>
                                <span>Following</span>
                              </>
                            ) : (
                              <>
                                <span aria-hidden="true" className="mr-1">
                                  ➕
                                </span>
                                <span>Follow</span>
                              </>
                            )}
                          </button>
                        </form>
                      ) : null}
                    </div>
                    {p.author.headline ? (
                      <div className="text-sm text-muted-foreground">{p.author.headline}</div>
                    ) : null}
                    <div className="text-xs text-muted-foreground">
                      <time suppressHydrationWarning>{formatTimeAgo(p.createdAt)}</time>
                      {p.updatedAt.getTime() > p.createdAt.getTime() ? (
                        <span className="ml-2">נערך</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {p.authorId === me.id ? (
                  <div className="flex items-center gap-2 text-xs">
                    <Link href={`/post/${p.id}/edit`} className="ui-action">
                      <span aria-hidden="true" className="mr-1">
                        ✎
                      </span>
                      <span>Edit</span>
                    </Link>
                    <form action={deletePost}>
                      <input type="hidden" name="postId" value={p.id} />
                      <button type="submit" className="ui-action">
                        <span aria-hidden="true" className="mr-1">
                          🗑️
                        </span>
                        <span>Delete</span>
                      </button>
                    </form>
                  </div>
                ) : null}
              </div>

              {p.project ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Project: {p.project.title}
                </p>
              ) : null}

              {p.content ? <p className="mt-3 whitespace-pre-wrap">{p.content}</p> : null}

              {p.repostOf ? (
                <div className="mt-3">
                  <div className="mb-2 text-sm text-muted-foreground">
                    <span className="mr-2" aria-hidden="true">🔁</span>
                    <span>
                      Repost ·{" "}
                      <Link href={`/#post-${p.repostOf.id}`} className="ui-link">
                        View original
                      </Link>
                    </span>
                  </div>

                  <div className="rounded-md border border-border bg-card p-3">
                    <div className="flex items-start gap-3">
                      <Avatar user={p.repostOf.author} size="sm" />

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2">
                          <Link href={`/u/${p.repostOf.author.username}`} className="font-medium hover:underline">
                            {p.repostOf.author.name ?? p.repostOf.author.username}
                          </Link>
                          <span className="text-sm text-muted-foreground">@{p.repostOf.author.username}</span>
                        </div>
                        {p.repostOf.author.headline ? (
                          <div className="text-sm text-muted-foreground">{p.repostOf.author.headline}</div>
                        ) : null}
                        <time className="text-xs text-muted-foreground" suppressHydrationWarning>
                          {formatTimeAgo(p.repostOf.createdAt)}
                          {p.repostOf.updatedAt.getTime() > p.repostOf.createdAt.getTime() ? (
                            <span className="ml-2">נערך</span>
                          ) : null}
                        </time>
                      </div>
                    </div>

                    {p.repostOf.project ? (
                      <p className="mt-1 text-sm text-muted-foreground">Project: {p.repostOf.project.title}</p>
                    ) : null}

                    <p className="mt-3 whitespace-pre-wrap">{p.repostOf.content}</p>

                    {p.repostOf.topics.length ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        Topics: {p.repostOf.topics.map((t) => t.topic.name).join(", ")}
                      </p>
                    ) : null}

                    {p.repostOf.imageUrls.length ? (
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {p.repostOf.imageUrls.map((url) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={url}
                            src={toPublicMediaUrl(url) ?? url}
                            alt="Post image"
                            className="w-full rounded-md border border-border object-cover"
                          />
                        ))}
                      </div>
                    ) : null}

                    {p.repostOf.videoUrl ? (
                      <div className="mt-3">
                        {(() => {
                          const src = toPublicMediaUrl(p.repostOf.videoUrl) ?? p.repostOf.videoUrl;
                          return (
                        <video
                          className="w-full rounded-md border border-border"
                          controls
                          playsInline
                          preload="metadata"
                          src={src}
                        >
                          <a href={src} target="_blank" rel="noreferrer" className="ui-link">
                            {src}
                          </a>
                        </video>
                          );
                        })()}
                      </div>
                    ) : null}

                    {p.repostOf.audioUrl ? (
                      <p className="mt-2 text-sm">
                        Audio: {" "}
                        {(() => {
                          const href = toPublicMediaUrl(p.repostOf.audioUrl) ?? p.repostOf.audioUrl;
                          return (
                            <a href={href} target="_blank" rel="noreferrer" className="ui-link">
                              {href}
                            </a>
                          );
                        })()}
                      </p>
                    ) : null}

                    {p.repostOf.attachmentUrl ? (
                      <p className="mt-2 text-sm">
                        Attachment: {" "}
                        {(() => {
                          const href = toPublicMediaUrl(p.repostOf.attachmentUrl) ?? p.repostOf.attachmentUrl;
                          return (
                            <a href={href} target="_blank" rel="noreferrer" className="ui-link">
                              {p.repostOf.attachmentName || href}
                            </a>
                          );
                        })()}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {p.topics.length ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Topics: {p.topics.map((t) => t.topic.name).join(", ")}
                </p>
              ) : null}

              {p.imageUrls.length ? (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {p.imageUrls.map((url) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={url}
                      src={toPublicMediaUrl(url) ?? url}
                      alt="Post image"
                        className="w-full rounded-md border border-border object-cover"
                    />
                  ))}
                </div>
              ) : null}

              {p.videoUrl ? (
                <div className="mt-3">
                  {(() => {
                    const src = toPublicMediaUrl(p.videoUrl) ?? p.videoUrl;
                    return (
                  <video
                    className="w-full rounded-md border border-border"
                    controls
                    playsInline
                    preload="metadata"
                    src={src}
                  >
                    <a href={src} target="_blank" rel="noreferrer" className="ui-link">
                      {src}
                    </a>
                  </video>
                    );
                  })()}
                </div>
              ) : null}

              {p.audioUrl ? (
                <p className="mt-2 text-sm">
                  Audio: {" "}
                  {(() => {
                    const href = toPublicMediaUrl(p.audioUrl) ?? p.audioUrl;
                    return (
                      <a href={href} target="_blank" rel="noreferrer" className="ui-link">
                        {href}
                      </a>
                    );
                  })()}
                </p>
              ) : null}

              {p.attachmentUrl ? (
                <p className="mt-2 text-sm">
                  Attachment: {" "}
                  {(() => {
                    const href = toPublicMediaUrl(p.attachmentUrl) ?? p.attachmentUrl;
                    return (
                      <a href={href} target="_blank" rel="noreferrer" className="ui-link">
                        {p.attachmentName || href}
                      </a>
                    );
                  })()}
                </p>
              ) : null}

              <PostFooter
                postId={p.id}
                returnTo="/"
                likeCount={p._count.likes}
                commentCount={topLevelCommentCountByPostId.get(p.id) ?? 0}
                myReaction={p.likes[0]?.reaction ?? null}
                topReactions={(reactionByPostId.get(p.id) ?? [])
                  .slice()
                  .sort((a, b) => b.count - a.count)
                  .map((x) => x.reaction)
                  .slice(0, 3)}
                toggleLikeAction={togglePostLike}
                initialComments={
                  p.comments
                    .slice()
                    .reverse()
                    .map((c) => ({
                      id: c.id,
                      content: c.content,
                      createdAt: c.createdAt.toISOString(),
                      author: c.author,
                      reactionCount: c._count.reactions,
                      replyCount: c._count.replies,
                    }))
                }
                addCommentAction={addPostComment}
                toggleCommentReactionAction={togglePostCommentReaction}
                repostAction={repostPost}
                shareAction={sharePost}
              />
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
