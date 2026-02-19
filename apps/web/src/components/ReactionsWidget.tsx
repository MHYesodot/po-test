"use client";

import { useCallback, useMemo, useState } from "react";

export type ReactionType = "LIKE" | "LOVE" | "CELEBRATE" | "SUPPORT" | "INSIGHTFUL" | "FUNNY";

type ReactionMeta = { key: ReactionType; emoji: string; label: string };

const REACTIONS: ReactionMeta[] = [
  { key: "LIKE", emoji: "👍", label: "Like" },
  { key: "LOVE", emoji: "❤️", label: "Love" },
  { key: "CELEBRATE", emoji: "🎉", label: "Celebrate" },
  { key: "SUPPORT", emoji: "🙏", label: "Support" },
  { key: "INSIGHTFUL", emoji: "💡", label: "Insightful" },
  { key: "FUNNY", emoji: "😂", label: "Funny" },
];

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function metaFor(key: string | null | undefined) {
  return REACTIONS.find((r) => r.key === key) ?? null;
}

function formatCount(n: number) {
  const safe = Number(n ?? 0);
  if (!Number.isFinite(safe) || safe <= 0) return "0";
  if (safe > 99) return "99+";
  return String(Math.floor(safe));
}

type ReactionListItem = {
  id: string;
  reaction: ReactionType;
  createdAt: string;
  user: { username: string; name: string | null; avatarUrl: string | null };
};

type ReactionsApiResponse = {
  items: ReactionListItem[];
  nextCursor: string | null;
};

type Props = {
  targetType: "post" | "project";
  targetId: string;
  returnTo: string;
  myReaction: ReactionType | null;
  topReactions: ReactionType[];
  totalCount: number;
  toggleAction: (formData: FormData) => Promise<void>;
  variant?: "default" | "toolbar";
};

export function ReactionsWidget(props: Props) {
  const { targetType, targetId, returnTo, myReaction, topReactions, totalCount, toggleAction, variant = "default" } = props;

  const [panelOpen, setPanelOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ReactionListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const currentMeta = useMemo(() => metaFor(myReaction), [myReaction]);

  const stack = useMemo(() => {
    const unique: ReactionType[] = [];
    for (const k of topReactions) {
      if (!unique.includes(k)) unique.push(k);
    }
    return unique.slice(0, 3).map((k) => metaFor(k)).filter(Boolean) as ReactionMeta[];
  }, [topReactions]);

  const endpointBase = targetType === "post" ? "/api/posts" : "/api/projects";

  const fetchMore = useCallback(
    async (cursor: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const url = new URL(`${endpointBase}/${encodeURIComponent(targetId)}/reactions`, window.location.origin);
        url.searchParams.set("take", "20");
        if (cursor) url.searchParams.set("cursor", cursor);
        const res = await fetch(url.toString(), { headers: { accept: "application/json" }, cache: "no-store" });
        if (!res.ok) throw new Error(`Failed (${res.status})`);
        const data = (await res.json()) as ReactionsApiResponse;
        setItems((prev) => (cursor ? [...prev, ...data.items] : data.items));
        setNextCursor(data.nextCursor);
      } catch (e) {
        setError((e as Error)?.message || "Failed to load reactions");
      } finally {
        setLoading(false);
      }
    },
    [endpointBase, targetId],
  );

  async function openPanel() {
    setPanelOpen(true);
    if (items.length === 0 && !loading) {
      await fetchMore(null);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <form action={toggleAction}>
        <input type="hidden" name={targetType === "post" ? "postId" : "projectId"} value={targetId} />
        <input type="hidden" name="returnTo" value={returnTo} />

        <details
          className="relative"
          onToggle={(e) => {
            const el = e.currentTarget;
            if (el.open) {
              void openPanel();
            } else {
              setPanelOpen(false);
              setError(null);
            }
          }}
        >
          <summary className={cn("ui-action list-none cursor-pointer", variant === "toolbar" ? "flex w-full items-center justify-center gap-2 py-2" : "")}>
            <span className="inline-flex items-center gap-2">
              {variant !== "toolbar" ? (
                <span className="inline-flex items-center">
                  {stack.map((m, idx) => (
                    <span
                      key={m.key}
                      className={cn(
                        "inline-flex h-5 w-5 items-center justify-center rounded-full bg-card ring-1 ring-border",
                        idx === 0 ? "" : "-ml-2",
                      )}
                      title={m.label}
                      aria-label={m.label}
                    >
                      <span className="text-sm leading-none">{m.emoji}</span>
                    </span>
                  ))}
                </span>
              ) : (
                <span aria-hidden="true">{currentMeta?.emoji ?? "👍"}</span>
              )}

              <span className="text-sm">
                {variant === "toolbar" ? "Like" : (currentMeta ? `${currentMeta.emoji} ${currentMeta.label}` : "React")}
              </span>

              {variant !== "toolbar" ? (
                <span className="text-sm text-muted-foreground">{formatCount(totalCount)}</span>
              ) : null}
            </span>
          </summary>

          <div className="absolute left-0 top-full z-10 mt-2 min-w-[16rem] rounded-lg border border-border/60 bg-card p-2 shadow-sm">
            <div className="flex items-center gap-1">
              {REACTIONS.map((r) => (
                <button
                  key={r.key}
                  type="submit"
                  name="reaction"
                  value={r.key}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-muted"
                  title={r.label}
                  aria-label={r.label}
                >
                  <span className="text-lg">{r.emoji}</span>
                </button>
              ))}
            </div>

            <div className="mt-2 flex items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground">Click the same emoji again to remove.</div>
              {totalCount > 0 ? <div className="text-xs text-muted-foreground">Reactions</div> : null}
            </div>

            {panelOpen ? (
              <div className="mt-3 border-t border-border/60 pt-3">
                {error ? <div className="text-xs text-destructive">{error}</div> : null}
                <div className="space-y-3">
                  {items.map((it) => (
                    <div key={it.id} className="rounded-md border border-border/60 bg-card p-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-lg" aria-hidden="true">
                            {metaFor(it.reaction)?.emoji ?? "👍"}
                          </span>
                          <div className="text-sm">
                            <span className="font-medium">{it.user.name ?? it.user.username}</span>
                            <span className="text-muted-foreground"> @{it.user.username}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}

                  {nextCursor ? (
                    <button
                      type="button"
                      className="ui-btn ui-btn-secondary w-full"
                      disabled={loading}
                      onClick={() => void fetchMore(nextCursor)}
                    >
                      {loading ? "Loading…" : "Load more"}
                    </button>
                  ) : null}

                  {loading && items.length === 0 ? (
                    <div className="text-sm text-muted-foreground">Loading…</div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </details>
      </form>
    </div>
  );
}
