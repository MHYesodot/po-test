import Link from "next/link";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { graph } from "@/lib/graph";
import { addPostComment, createPost, deletePost, togglePostLike } from "@/app/actions";
import { CreatePostWidget } from "@/components/CreatePostWidget";

export default async function Home() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;

  if (!email) {
    return (
      <main className="space-y-4">
        <h1 className="text-2xl font-semibold">Portfolio Network</h1>
        <p className="text-muted-foreground">
          Create a profile, share your projects, and post updates.
        </p>
        <Link
          href="/auth"
          className="ui-btn ui-btn-primary px-4"
        >
          Sign in
        </Link>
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
      author: { select: { username: true, name: true, avatarUrl: true } },
      project: { select: { id: true, title: true, ownerId: true } },
      topics: { include: { topic: { select: { name: true, slug: true } } } },
      likes: { where: { userId: me.id }, select: { id: true } },
      comments: {
        take: 3,
        orderBy: { createdAt: "desc" },
        include: { author: { select: { username: true, name: true } } },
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
            author: { select: { username: true, name: true, avatarUrl: true } },
            project: { select: { id: true, title: true, ownerId: true } },
            topics: { include: { topic: { select: { name: true, slug: true } } } },
            likes: { where: { userId: me.id }, select: { id: true } },
            comments: {
              take: 3,
              orderBy: { createdAt: "desc" },
              include: { author: { select: { username: true, name: true } } },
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

  return (
    <main className="space-y-6">
      <CreatePostWidget
        me={{ username: me.username, name: me.name, avatarUrl: me.avatarUrl }}
        createPostAction={createPost}
      />

      {merged.length === 0 ? (
        <p className="text-muted-foreground">No posts yet.</p>
      ) : (
        <div className="space-y-4">
          {merged.map((p) => (
            <article
              key={p.id}
              className="ui-card-padded"
            >
              <div className="flex items-center justify-between gap-3">
                <Link
                  href={`/u/${p.author.username}`}
                  className="font-medium hover:underline"
                >
                  {p.author.name ?? p.author.username}
                </Link>
                <div className="flex items-center gap-3">
                  <time className="text-xs text-muted-foreground">
                    {p.createdAt.toLocaleString()}
                  </time>
                  {p.authorId === me.id ? (
                    <div className="flex items-center gap-2 text-xs">
                      <Link href={`/post/${p.id}/edit`} className="ui-action">
                        Edit
                      </Link>
                      <form action={deletePost}>
                        <input type="hidden" name="postId" value={p.id} />
                        <button type="submit" className="ui-action">
                          Delete
                        </button>
                      </form>
                    </div>
                  ) : null}
                </div>
              </div>

              {p.project ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Project: {p.project.title}
                </p>
              ) : null}

              <p className="mt-3 whitespace-pre-wrap">{p.content}</p>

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
                      src={url}
                      alt="Post image"
                        className="w-full rounded-md border border-border object-cover"
                    />
                  ))}
                </div>
              ) : null}

              {p.videoUrl ? (
                <div className="mt-3">
                  <video
                    className="w-full rounded-md border border-border"
                    controls
                    playsInline
                    preload="metadata"
                    src={p.videoUrl}
                  >
                    <a href={p.videoUrl} target="_blank" rel="noreferrer" className="ui-link">
                      {p.videoUrl}
                    </a>
                  </video>
                </div>
              ) : null}

              {p.audioUrl ? (
                <p className="mt-2 text-sm">
                  Audio: {" "}
                  <a
                    href={p.audioUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ui-link"
                  >
                    {p.audioUrl}
                  </a>
                </p>
              ) : null}

              {(p as any).attachmentUrl ? (
                <p className="mt-2 text-sm">
                  Attachment: {" "}
                  <a
                    href={(p as any).attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ui-link"
                  >
                    {(p as any).attachmentName || (p as any).attachmentUrl}
                  </a>
                </p>
              ) : null}

              <div className="mt-4 flex items-center gap-4 text-sm">
                <form action={togglePostLike}>
                  <input type="hidden" name="postId" value={p.id} />
                  <input type="hidden" name="returnTo" value="/" />
                  <button type="submit" className="ui-action">
                    {p.likes.length ? "Unlike" : "Like"} ({p._count.likes})
                  </button>
                </form>
                <span className="text-muted-foreground">
                  Comments: {p._count.comments}
                </span>
              </div>

              <form action={addPostComment} className="mt-3 flex gap-2">
                <input type="hidden" name="postId" value={p.id} />
                <input type="hidden" name="returnTo" value="/" />
                <input
                  name="content"
                  className="ui-input"
                  placeholder="Write a comment…"
                />
                <button type="submit" className="ui-btn ui-btn-primary">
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
                        <span className="text-muted-foreground">: </span>
                        <span>{c.content}</span>
                      </div>
                    ))}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
