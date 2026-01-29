"use client";

import { useEffect, useMemo, useState } from "react";

import { PostComments } from "@/components/PostComments";
import { ReactionsWidget } from "@/components/ReactionsWidget";

type ReactionType = "LIKE" | "LOVE" | "CELEBRATE" | "SUPPORT" | "INSIGHTFUL" | "FUNNY";

type ThreadItem = {
  id: string;
  content: string;
  createdAt: string;
  author: { username: string; name: string | null };
  reactionCount: number;
  replyCount: number;
};

const REACTION_META: Record<ReactionType, { emoji: string; label: string }> = {
  LIKE: { emoji: "👍", label: "Like" },
  LOVE: { emoji: "❤️", label: "Love" },
  CELEBRATE: { emoji: "🎉", label: "Celebrate" },
  SUPPORT: { emoji: "🙏", label: "Support" },
  INSIGHTFUL: { emoji: "💡", label: "Insightful" },
  FUNNY: { emoji: "😂", label: "Funny" },
};

function uniqueTop(items: ReactionType[]) {
  const out: ReactionType[] = [];
  for (const x of items) if (!out.includes(x)) out.push(x);
  return out.slice(0, 3);
}

function getPostAnchorUrl(postId: string) {
  if (typeof window === "undefined") return `/#post-${postId}`;
  return `${window.location.origin}/#post-${postId}`;
}

type Props = {
  postId: string;
  returnTo: string;

  likeCount: number;
  commentCount: number;

  myReaction: ReactionType | null;
  topReactions: ReactionType[];
  toggleLikeAction: (formData: FormData) => Promise<void>;

  initialComments: ThreadItem[];
  addCommentAction: (formData: FormData) => Promise<void>;
  toggleCommentReactionAction: (formData: FormData) => Promise<void>;

  repostAction: (formData: FormData) => Promise<void>;
  shareAction: (postId: string) => Promise<void>;
};

export function PostFooter(props: Props) {
  const {
    postId,
    returnTo,
    likeCount,
    commentCount,
    myReaction,
    topReactions,
    toggleLikeAction,
    initialComments,
    addCommentAction,
    toggleCommentReactionAction,
    repostAction,
    shareAction,
  } = props;

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [repostOpen, setRepostOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const stack = useMemo(() => uniqueTop(topReactions), [topReactions]);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);

  async function share() {
    const url = getPostAnchorUrl(postId);
    try {
      await shareAction(postId);
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // no-op
    }
  }

  return (
    <div className="mt-3">
      {(likeCount > 0 || commentCount > 0) ? (
        <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            {likeCount > 0 ? (
              <span className="inline-flex items-center">
                {stack.map((k, idx) => (
                  <span
                    key={k}
                    className={
                      "inline-flex h-5 w-5 items-center justify-center rounded-full bg-card ring-1 ring-border" +
                      (idx === 0 ? "" : " -ml-2")
                    }
                    title={REACTION_META[k].label}
                    aria-label={REACTION_META[k].label}
                  >
                    <span className="text-sm leading-none">{REACTION_META[k].emoji}</span>
                  </span>
                ))}
              </span>
            ) : null}
            <span>
              {likeCount} {likeCount === 1 ? "reaction" : "reactions"}
            </span>
          </div>
          <div>
            {commentCount} {commentCount === 1 ? "comment" : "comments"}
          </div>
        </div>
      ) : null}

      <div className="mt-2 border-t border-border/60">
        <div className="flex items-center justify-between">
          <div className="flex flex-1">
            <div className="flex-1 py-2">
              <ReactionsWidget
                targetType="post"
                targetId={postId}
                returnTo={returnTo}
                myReaction={myReaction}
                topReactions={topReactions}
                totalCount={likeCount}
                toggleAction={toggleLikeAction}
                variant="toolbar"
              />
            </div>

            <button
              type="button"
              className="ui-action flex flex-1 items-center justify-center gap-2 py-2"
              onClick={() => setCommentsOpen((v) => !v)}
              aria-expanded={commentsOpen}
            >
              <span aria-hidden="true">💬</span>
              <span>Comment</span>
            </button>

            <button
              type="button"
              className="ui-action flex flex-1 items-center justify-center gap-2 py-2"
              onClick={() => setRepostOpen((v) => !v)}
              aria-expanded={repostOpen}
            >
              <span aria-hidden="true">🔁</span>
              <span>Repost</span>
            </button>

            <button type="button" className="ui-action flex flex-1 items-center justify-center gap-2 py-2" onClick={() => void share()}>
              <span aria-hidden="true">🔗</span>
              <span>{copied ? "Copied" : "Share"}</span>
            </button>
          </div>
        </div>
      </div>

      {repostOpen ? (
        <div className="mt-3 rounded-md border border-border bg-card p-3">
          <form action={repostAction} className="space-y-2">
            <input type="hidden" name="postId" value={postId} />
            <input type="hidden" name="returnTo" value={returnTo} />
            <textarea
              name="content"
              className="ui-input min-h-[84px] w-full resize-y"
              placeholder="Add a comment (optional)"
            />
            <div className="flex items-center justify-end gap-2">
              <button type="button" className="ui-action" onClick={() => setRepostOpen(false)}>
                <span aria-hidden="true" className="mr-2">
                  ✖
                </span>
                <span>Cancel</span>
              </button>
              <button type="submit" className="ui-btn ui-btn-primary px-4">
                <span aria-hidden="true" className="mr-2">
                  🔁
                </span>
                <span>Repost</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {commentsOpen ? (
        <div className="mt-3">
          <PostComments
            postId={postId}
            returnTo={returnTo}
            totalCount={commentCount}
            initialItems={initialComments}
            addCommentAction={addCommentAction}
            toggleCommentReactionAction={toggleCommentReactionAction}
          />
        </div>
      ) : null}
    </div>
  );
}
