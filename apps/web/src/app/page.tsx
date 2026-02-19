import Link from "next/link";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { formatTimeAgo } from "@/lib/time";
import {
  addPostComment,
  createPost,
  deletePost,
  getHomeFeedData,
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
import { getSessionUser } from "@/lib/userDirectory";

export default async function Home() {
  const session = await getServerSession(authOptions);
  const sessionUser = getSessionUser(session);

  if (!sessionUser?.id) {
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

  const feed = await getHomeFeedData({ meId: sessionUser.id });
  if (!feed) {
    return (
      <main>
        <p>Account not found.</p>
      </main>
    );
  }

  const { me, merged, followingSet, reactionByPostId, topLevelCommentCountByPostId } = feed;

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
