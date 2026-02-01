"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { sendDirectMessageToMany } from "@/app/actions";
import { formatUtcYmdHm } from "@/lib/time";

type UserLite = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type Thread = {
  other: UserLite;
  content: string;
  createdAt: string;
};

function displayName(u: UserLite) {
  return (u.name ?? u.username).trim();
}

export function MessagesInbox({ meUsername, threads }: { meUsername: string; threads: Thread[] }) {
  const [search, setSearch] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [suggestions, setSuggestions] = useState<UserLite[]>([]);
  const [recipients, setRecipients] = useState<UserLite[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => {
      const name = displayName(t.other).toLowerCase();
      const username = t.other.username.toLowerCase();
      const content = (t.content ?? "").toLowerCase();
      return name.includes(q) || username.includes(q) || content.includes(q);
    });
  }, [search, threads]);

  useEffect(() => {
    const q = recipientQuery.trim();
    if (!composeOpen || q.length === 0) {
      setSuggestions([]);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const handle = setTimeout(async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
          headers: { "accept": "application/json" },
        });
        if (!res.ok) {
          setSuggestions([]);
          return;
        }
        const data = (await res.json()) as { users: UserLite[] };
        const selected = new Set(recipients.map((r) => r.username));
        setSuggestions((data.users ?? []).filter((u) => !selected.has(u.username)));
      } catch (e) {
        if ((e as { name?: string })?.name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => {
      clearTimeout(handle);
      controller.abort();
    };
  }, [composeOpen, recipientQuery, recipients]);

  return (
    <main className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Messages</h1>
          <p className="mt-1 text-sm text-muted-foreground">Direct messages between users.</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search messages…"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-72"
          />
          <button
            type="button"
            onClick={() => setComposeOpen((v) => !v)}
            className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
          >
            New message
          </button>
        </div>
      </div>

      {composeOpen ? (
        <section className="rounded-lg border border-border/60 bg-card p-4">
          <h2 className="text-sm font-semibold">New message</h2>
          <p className="mt-1 text-sm text-muted-foreground">Search users and add one or more recipients.</p>

          <div className="mt-3 flex flex-wrap gap-2">
            {recipients.map((r) => (
              <button
                key={r.username}
                type="button"
                className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background px-3 py-1 text-sm"
                onClick={() => setRecipients((xs) => xs.filter((x) => x.username !== r.username))}
                title="Remove"
              >
                {r.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.avatarUrl} alt={displayName(r)} className="h-5 w-5 rounded-full object-cover" />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full border border-border/60 bg-muted text-[10px] font-medium">
                    {displayName(r).slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span>{displayName(r)}</span>
                <span className="text-muted-foreground">×</span>
              </button>
            ))}
          </div>

          <div className="mt-3">
            <input
              value={recipientQuery}
              onChange={(e) => setRecipientQuery(e.target.value)}
              placeholder="Type a name or username…"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />

            {loading || suggestions.length ? (
              <div className="mt-2 rounded-md border border-border/60 bg-background">
                {loading ? (
                  <div className="p-3 text-sm text-muted-foreground">Searching…</div>
                ) : (
                  <div className="max-h-64 overflow-auto">
                    {suggestions.map((u) => (
                      <button
                        key={u.username}
                        type="button"
                        onClick={() => {
                          setRecipients((xs) => (xs.some((x) => x.username === u.username) ? xs : [...xs, u]));
                          setRecipientQuery("");
                          setSuggestions([]);
                        }}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
                      >
                        {u.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={u.avatarUrl} alt={displayName(u)} className="h-8 w-8 rounded-full object-cover" />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-muted text-xs font-medium">
                            {displayName(u).slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-medium">{displayName(u)}</div>
                          <div className="text-xs text-muted-foreground">@{u.username}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <form
            action={sendDirectMessageToMany}
            className="mt-4 space-y-2"
            onSubmit={(e) => {
              if (recipients.length === 0) {
                e.preventDefault();
                return;
              }
            }}
          >
            <input type="hidden" name="returnTo" value="/messages" />
            <input type="hidden" name="recipients" value={recipients.map((r) => r.username).join(",")} />
            <textarea
              name="content"
              rows={3}
              required
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder={recipients.length <= 1 ? "Write a message…" : `Write a message to ${recipients.length} recipients…`}
            />
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground">
                Signed in as <span className="font-medium text-foreground">@{meUsername}</span>
              </div>
              <button
                className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
                disabled={recipients.length === 0}
              >
                Send
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {threads.length === 0 ? (
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <p className="text-sm text-muted-foreground">No messages yet.</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Open any profile and click <span className="font-medium text-foreground">Message</span> to start a chat.
          </p>
        </div>
      ) : filteredThreads.length === 0 ? (
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <p className="text-sm text-muted-foreground">No matches.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredThreads.map((t) => (
            <Link
              key={t.other.username}
              href={`/messages/${t.other.username}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card p-3 transition-colors hover:bg-muted"
            >
              <div className="flex min-w-0 items-center gap-3">
                {t.other.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={t.other.avatarUrl}
                    alt={displayName(t.other)}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border/60 bg-muted text-sm font-medium">
                    {displayName(t.other).slice(0, 1).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0">
                  <div className="font-semibold">{displayName(t.other)}</div>
                  <div className="truncate text-sm text-muted-foreground">{t.content}</div>
                </div>
              </div>

              <time className="shrink-0 text-xs text-muted-foreground">
                {formatUtcYmdHm(t.createdAt)}
              </time>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
