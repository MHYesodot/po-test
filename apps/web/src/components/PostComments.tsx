"use client";

import { useCallback, useMemo, useState } from "react";

type CommentAuthor = { username: string; name: string | null };

type ThreadItem = {
  id: string;
  content: string;
  createdAt: string;
  author: CommentAuthor;
  reactionCount: number;
  replyCount: number;
};

type ApiResponse = {
  items: ThreadItem[];
  nextCursor: string | null;
};

const COMMENT_REACTIONS = ["LIKE", "LOVE", "CELEBRATE", "SUPPORT", "INSIGHTFUL", "FUNNY"] as const;
const COMMENT_REACTION_META: Record<(typeof COMMENT_REACTIONS)[number], { emoji: string; label: string }> = {
  LIKE: { emoji: "👍", label: "Like" },
  LOVE: { emoji: "❤️", label: "Love" },
  CELEBRATE: { emoji: "🎉", label: "Celebrate" },
  SUPPORT: { emoji: "🙏", label: "Support" },
  INSIGHTFUL: { emoji: "💡", label: "Insightful" },
  FUNNY: { emoji: "😂", label: "Funny" },
};

type Props = {
  postId: string;
  returnTo: string;
  totalCount: number;
  initialItems: ThreadItem[];
  addCommentAction: (formData: FormData) => Promise<void>;
  toggleCommentReactionAction: (formData: FormData) => Promise<void>;
};

type ThreadState = {
  expanded: boolean;
  loading: boolean;
  error: string | null;
  items: ThreadItem[];
  nextCursor: string | null;
};

function defaultThreadState(): ThreadState {
  return { expanded: false, loading: false, error: null, items: [], nextCursor: null };
}

export function PostComments(props: Props) {
  const { postId, returnTo, totalCount, initialItems, addCommentAction, toggleCommentReactionAction } = props;

  const previewCount = 3;
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ThreadItem[]>(initialItems);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [replyThreads, setReplyThreads] = useState<Record<string, ThreadState>>({});

  const shown = useMemo(() => (expanded ? items : items.slice(-previewCount)), [expanded, items]);

  const loadMore = useCallback(
    async (cursor: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const url = new URL(`/api/posts/${encodeURIComponent(postId)}/comments`, window.location.origin);
        url.searchParams.set("take", "20");
        if (cursor) url.searchParams.set("cursor", cursor);
        const res = await fetch(url.toString(), { headers: { accept: "application/json" }, cache: "no-store" });
        if (!res.ok) throw new Error(`Failed (${res.status})`);
        const data = (await res.json()) as ApiResponse;
        setItems((prev) => (cursor ? [...prev, ...data.items] : data.items));
        setNextCursor(data.nextCursor);
      } catch (e) {
        setError((e as Error)?.message || "Failed to load comments");
      } finally {
        setLoading(false);
      }
    },
    [postId],
  );

  const loadReplies = useCallback(async (commentId: string, cursor: string | null) => {
    const url = new URL(`/api/post-comments/${encodeURIComponent(commentId)}/replies`, window.location.origin);
    url.searchParams.set("take", "20");
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await fetch(url.toString(), { headers: { accept: "application/json" }, cache: "no-store" });
    if (!res.ok) throw new Error(`Failed (${res.status})`);
    return (await res.json()) as ApiResponse;
  }, []);

  const toggleReplies = useCallback(
    async (commentId: string) => {
      const existing = replyThreads[commentId] ?? defaultThreadState();
      const nextExpanded = !existing.expanded;

      setReplyThreads((prev) => ({
        ...prev,
        [commentId]: {
          ...existing,
          expanded: nextExpanded,
          error: null,
          loading: nextExpanded && existing.items.length === 0,
        },
      }));

      if (!nextExpanded) return;
      if (existing.items.length > 0) return;

      try {
        const data = await loadReplies(commentId, null);
        setReplyThreads((prev) => ({
          ...prev,
          [commentId]: { expanded: true, loading: false, error: null, items: data.items, nextCursor: data.nextCursor },
        }));
      } catch (e) {
        setReplyThreads((prev) => ({
          ...prev,
          [commentId]: {
            expanded: true,
            loading: false,
            error: (e as Error)?.message || "Failed to load replies",
            items: existing.items,
            nextCursor: existing.nextCursor,
          },
        }));
      }
    },
    [loadReplies, replyThreads],
  );

  const loadMoreReplies = useCallback(
    async (commentId: string) => {
      const existing = replyThreads[commentId] ?? defaultThreadState();
      const cursor = existing.nextCursor;
      if (!cursor) return;

      setReplyThreads((prev) => ({
        ...prev,
        [commentId]: { ...existing, expanded: true, loading: true, error: null },
      }));

      try {
        const data = await loadReplies(commentId, cursor);
        setReplyThreads((prev) => ({
          ...prev,
          [commentId]: {
            expanded: true,
            loading: false,
            error: null,
            items: [...existing.items, ...data.items],
            nextCursor: data.nextCursor,
          },
        }));
      } catch (e) {
        setReplyThreads((prev) => ({
          ...prev,
          [commentId]: {
            expanded: true,
            loading: false,
            error: (e as Error)?.message || "Failed to load replies",
            items: existing.items,
            nextCursor: existing.nextCursor,
          },
        }));
      }
    },
    [loadReplies, replyThreads],
  );

  async function openAll() {
    setExpanded(true);
    if (items.length < Math.min(totalCount, previewCount) && !loading) {
      await loadMore(null);
      return;
    }
    if (nextCursor === null && items.length <= initialItems.length) {
      await loadMore(null);
    }
  }

  return (
    <div className="mt-3">
      <form action={addCommentAction} className="flex gap-2">
        <input type="hidden" name="postId" value={postId} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <input name="content" className="ui-input" placeholder="Write a comment…" />
        <button type="submit" className="ui-btn ui-btn-primary">
          Send
        </button>
      </form>

      {totalCount > previewCount && !expanded ? (
        <button type="button" className="ui-link mt-2 text-sm" onClick={() => void openAll()}>
          View all {totalCount} comments
        </button>
      ) : null}

      {error ? <div className="mt-2 text-xs text-destructive">{error}</div> : null}

      {shown.length ? (
        <div className="mt-3 divide-y divide-border/60">
          {shown.map((c) => (
            <ThreadNode
              key={c.id}
              postId={postId}
              returnTo={returnTo}
              item={c}
              depth={0}
              addCommentAction={addCommentAction}
              toggleCommentReactionAction={toggleCommentReactionAction}
              replyThreads={replyThreads}
              onToggleReplies={toggleReplies}
              onLoadMoreReplies={loadMoreReplies}
            />
          ))}

          {expanded ? (
            <div className="flex items-center justify-between">
              {nextCursor ? (
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  disabled={loading}
                  onClick={() => void loadMore(nextCursor)}
                >
                  {loading ? "Loading…" : "Load more comments"}
                </button>
              ) : (
                <div className="text-xs text-muted-foreground">No more comments</div>
              )}

              <button type="button" className="ui-action text-xs" onClick={() => setExpanded(false)}>
                Hide
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ThreadNode(props: {
  postId: string;
  returnTo: string;
  item: ThreadItem;
  depth: number;
  addCommentAction: (formData: FormData) => Promise<void>;
  toggleCommentReactionAction: (formData: FormData) => Promise<void>;
  replyThreads: Record<string, ThreadState>;
  onToggleReplies: (commentId: string) => Promise<void>;
  onLoadMoreReplies: (commentId: string) => Promise<void>;
}) {
  const {
    postId,
    returnTo,
    item,
    depth,
    addCommentAction,
    toggleCommentReactionAction,
    replyThreads,
    onToggleReplies,
    onLoadMoreReplies,
  } = props;

  const thread = replyThreads[item.id] ?? defaultThreadState();
  const showToggle = item.replyCount > 0;

  return (
    <div className={depth === 0 ? "py-2 text-sm" : "py-2 text-sm"}>
      <div>
        <span className="font-medium">{item.author.name ?? item.author.username}</span>
        <span className="text-muted-foreground">: </span>
        <span>{item.content}</span>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <form action={toggleCommentReactionAction}>
          <input type="hidden" name="commentId" value={item.id} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <details className="relative inline-block">
            <summary className="ui-action list-none cursor-pointer text-xs">
              React {item.reactionCount ? `(${item.reactionCount})` : ""}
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

        <div className="flex items-center gap-3">
          {showToggle ? (
            <button type="button" className="ui-action text-xs" onClick={() => void onToggleReplies(item.id)}>
              {thread.expanded ? "Hide replies" : `View replies (${item.replyCount})`}
            </button>
          ) : null}

          <details>
            <summary className="ui-action list-none cursor-pointer text-xs">Reply</summary>
            <form action={addCommentAction} className="mt-2 flex gap-2">
              <input type="hidden" name="postId" value={postId} />
              <input type="hidden" name="parentCommentId" value={item.id} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <input name="content" className="ui-input" placeholder="Write a reply…" />
              <button type="submit" className="ui-btn ui-btn-primary">
                Send
              </button>
            </form>
          </details>
        </div>
      </div>

      {thread.expanded ? (
        <div className="mt-2 space-y-2 border-l border-border/60 pl-3">
          {thread.error ? <div className="text-xs text-destructive">{thread.error}</div> : null}
          {thread.loading && thread.items.length === 0 ? <div className="text-xs text-muted-foreground">Loading…</div> : null}

          {thread.items.map((child) => (
            <ThreadNode
              key={child.id}
              postId={postId}
              returnTo={returnTo}
              item={child}
              depth={depth + 1}
              addCommentAction={addCommentAction}
              toggleCommentReactionAction={toggleCommentReactionAction}
              replyThreads={replyThreads}
              onToggleReplies={onToggleReplies}
              onLoadMoreReplies={onLoadMoreReplies}
            />
          ))}

          {thread.nextCursor ? (
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              disabled={thread.loading}
              onClick={() => void onLoadMoreReplies(item.id)}
            >
              {thread.loading ? "Loading…" : "Load more replies"}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
