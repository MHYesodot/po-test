"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { connectRealtime } from "@/lib/realtimeClient";

function IconPlus({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}

function IconEmoji({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 10.5h.01M15.5 10.5h.01" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 15s1.5 2 4 2 4-2 4-2" />
    </svg>
  );
}

function IconMic({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 19v4" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 23h8" />
    </svg>
  );
}

function IconSend({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M22 2 11 13" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M22 2 15 22l-4-9-9-4 20-7Z" />
    </svg>
  );
}

type OtherUser = {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type Message = {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentMime?: string | null;
  createdAt: string;
  readAt: string | null;
};

type Props = {
  meId: string;
  other: OtherUser;
  messages: Message[];
  lastReadMessageId: string | null;
};

export function MessageThreadClient({ meId, other, messages, lastReadMessageId }: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const didInitialScrollRef = useRef(false);
  const latestServerCreatedAtRef = useRef<string | null>(null);
  const [locallyRead, setLocallyRead] = useState(() => new Set<string>());
  const [content, setContent] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [localMessages, setLocalMessages] = useState<Message[]>(() => messages);
  const [newBelowCount, setNewBelowCount] = useState(0);

  function autosizeInput() {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    const next = Math.min(el.scrollHeight, 160);
    el.style.height = `${next}px`;
  }

  useEffect(() => {
    setLocalMessages(messages);
  }, [messages]);

  useEffect(() => {
    autosizeInput();
  }, []);

  useEffect(() => {
    autosizeInput();
  }, [content]);

  useEffect(() => {
    const latest = [...localMessages]
      .filter((m) => !m.id.startsWith("temp:"))
      .at(-1);
    latestServerCreatedAtRef.current = latest?.createdAt ?? null;
  }, [localMessages]);

  const unreadIncomingIds = useMemo(() => {
    return localMessages
      .filter((m) => m.senderId === other.id && m.recipientId === meId && !m.readAt)
      .map((m) => m.id);
  }, [localMessages, meId, other.id]);

  async function markRead(messageId: string) {
    try {
      await fetch("/api/messages/read", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ messageId }),
      });
      setLocallyRead((prev) => {
        if (prev.has(messageId)) return prev;
        const next = new Set(prev);
        next.add(messageId);
        return next;
      });
    } catch {
      // best-effort
    }
  }

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    if (didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;

    // Open at the last read message (for context). If none, go to bottom.
    const targetId = lastReadMessageId;
    if (targetId) {
      const el = scroller.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(targetId)}"]`);
      if (el) {
        el.scrollIntoView({ block: "end" });
        return;
      }
    }

    scroller.scrollTop = scroller.scrollHeight;
  }, [lastReadMessageId]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    const unread = unreadIncomingIds.filter((id) => !locallyRead.has(id));
    if (unread.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset.messageId;
          if (!id) continue;
          if (locallyRead.has(id)) continue;
          void markRead(id);
        }
      },
      { root: scroller, threshold: 0.6 },
    );

    for (const id of unread) {
      const el = scroller.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [unreadIncomingIds, locallyRead]);

  const BOTTOM_EPS_PX = 8;

  function isNearBottom() {
    const scroller = scrollRef.current;
    if (!scroller) return true;
    const distance = scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight);
    return distance <= BOTTOM_EPS_PX;
  }

  function scrollToBottom() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    scroller.scrollTop = scroller.scrollHeight;
  }

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    const onScroll = () => {
      if (newBelowCount > 0 && isNearBottom()) {
        setNewBelowCount(0);
      }
    };

    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [newBelowCount]);

  useEffect(() => {
    const conn = connectRealtime({
      onEvent: (event) => {
        if (!event || typeof event !== "object") return;
        const type = (event as { type?: unknown }).type;
        if (type !== "dm:new") return;

        const fromUserId = (event as { fromUserId?: unknown }).fromUserId;
        const toUserId = (event as { toUserId?: unknown }).toUserId;
        if (typeof fromUserId !== "string" || typeof toUserId !== "string") return;

        // Only care about new messages in this thread sent to me.
        if (fromUserId !== other.id || toUserId !== meId) return;

        const after = latestServerCreatedAtRef.current;
        const qs = new URLSearchParams({ otherId: other.id });
        if (after) qs.set("after", after);

        void (async () => {
          try {
            const res = await fetch(`/api/messages/thread?${qs.toString()}`, {
              headers: { accept: "application/json" },
              cache: "no-store",
            });
            if (!res.ok) return;
            const data = (await res.json()) as { ok: boolean; messages?: Message[] };
            const incoming = (data.messages ?? []).filter((m) => m.senderId === other.id && m.recipientId === meId);
            if (!data.ok || incoming.length === 0) return;

            const wasNearBottom = isNearBottom();
            setLocalMessages((prev) => {
              const seen = new Set(prev.map((m) => m.id));
              const merged = [...prev];
              for (const m of data.messages ?? []) {
                if (!seen.has(m.id)) merged.push(m);
              }
              merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
              return merged;
            });

            // Never auto-scroll on incoming messages.
            // If the user isn't at the bottom, show an indicator so they can jump.
            if (!wasNearBottom) {
              setNewBelowCount((c) => c + incoming.length);
            }
          } catch {
            // best-effort
          }
        })();
      },
    });

    return () => conn.close();
  }, [meId, other.id]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (sending) return;

    if (!trimmed && !attachment) return;

    const fileToSend = attachment;

    const tempId = `temp:${Date.now()}:${Math.random().toString(16).slice(2)}`;
    const optimistic: Message = {
      id: tempId,
      senderId: meId,
      recipientId: other.id,
      content: trimmed,
      attachmentUrl: null,
      attachmentName: fileToSend?.name ?? null,
      attachmentMime: fileToSend?.type ?? null,
      createdAt: new Date().toISOString(),
      readAt: null,
    };

    setContent("");
    setAttachment(null);
    setLocalMessages((prev) => [...prev, optimistic]);
    requestAnimationFrame(scrollToBottom);

    setSending(true);
    try {
      const res = await (async () => {
        if (fileToSend) {
          const form = new FormData();
          form.set("recipientId", other.id);
          form.set("content", trimmed);
          form.set("attachment", fileToSend);
          return fetch("/api/messages/send", {
            method: "POST",
            headers: { accept: "application/json" },
            body: form,
          });
        }

        return fetch("/api/messages/send", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ recipientId: other.id, content: trimmed }),
        });
      })();

      if (!res.ok) throw new Error("send failed");
      const data = (await res.json()) as { ok: boolean; message?: Message };
      if (!data?.ok || !data.message) throw new Error("send failed");

      setLocalMessages((prev) =>
        prev.map((m) => (m.id === tempId ? data.message! : m)),
      );
      requestAnimationFrame(scrollToBottom);
    } catch {
      setLocalMessages((prev) => prev.filter((m) => m.id !== tempId));
      setContent(trimmed);
      if (fileToSend) setAttachment(fileToSend);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="min-h-0 h-full space-y-2 overflow-auto rounded-lg border border-border/60 bg-card p-3"
        >
          {localMessages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No messages yet. Say hi.</p>
          ) : (
            localMessages.map((m) => {
              const mine = m.senderId === meId;
              const effectiveReadAt = m.readAt ?? (locallyRead.has(m.id) ? new Date().toISOString() : null);
              const attachmentUrl = m.attachmentUrl ?? null;
              const attachmentName = m.attachmentName ?? null;
              const attachmentMime = m.attachmentMime ?? null;
              return (
                <div
                  key={m.id}
                  data-message-id={m.id}
                  className={mine ? "flex justify-end" : "flex justify-start"}
                >
                  <div
                    className={
                      mine
                        ? "max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                        : "max-w-[85%] rounded-lg border border-border/60 bg-background px-3 py-2 text-sm"
                    }
                  >
                    {m.content ? <div className="whitespace-pre-wrap">{m.content}</div> : null}

                    {attachmentUrl ? (
                      attachmentMime?.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={attachmentUrl}
                          alt={attachmentName ?? "Attachment"}
                          className="mt-2 max-h-64 w-auto rounded-md border border-border/60 object-contain"
                        />
                      ) : attachmentMime?.startsWith("video/") ? (
                        <video
                          src={attachmentUrl}
                          controls
                          className="mt-2 max-h-64 w-full rounded-md border border-border/60"
                        />
                      ) : (
                        <a
                          className={mine ? "ui-link mt-2 block break-all text-primary-foreground" : "ui-link mt-2 block break-all"}
                          href={attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {attachmentName ?? "Download attachment"}
                        </a>
                      )
                    ) : null}

                    <div
                      className={
                        mine
                          ? "mt-1 text-[10px] text-primary-foreground/80"
                          : "mt-1 text-[10px] text-muted-foreground"
                      }
                    >
                      {new Date(m.createdAt).toLocaleString()}
                      {!mine && m.senderId === other.id && m.recipientId === meId && !effectiveReadAt ? (
                        <span className="ml-2">• unread</span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {newBelowCount > 0 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
            <button
              type="button"
              className="pointer-events-auto ui-btn ui-btn-secondary"
              onClick={() => {
                setNewBelowCount(0);
                scrollToBottom();
              }}
            >
              {newBelowCount === 1 ? "יש הודעה חדשה למטה" : `יש ${newBelowCount} הודעות חדשות למטה`} ↓
            </button>
          </div>
        ) : null}
      </div>

      <div className="sticky bottom-0 z-10 mt-3 bg-background pb-3">
        <form className="space-y-2" onSubmit={handleSubmit}>
          {attachment ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-3 py-2 text-sm">
              <div className="min-w-0 truncate text-muted-foreground">{attachment.name}</div>
              <button type="button" className="ui-link shrink-0" onClick={() => setAttachment(null)}>
                Remove
              </button>
            </div>
          ) : null}

          <div className="flex items-end gap-2 rounded-full border border-border/60 bg-card px-2 py-2">
            <label
              className="ui-btn ui-btn-ghost h-9 w-9 shrink-0 rounded-full p-0 text-muted-foreground"
              role="button"
              aria-label="Attach"
              title="Attach"
            >
              <IconPlus className="h-5 w-5" />
              <input
                type="file"
                className="sr-only"
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0] ?? null;
                  setAttachment(f);
                  // allow selecting the same file again
                  e.currentTarget.value = "";
                }}
              />
            </label>

            <button
              type="button"
              className="ui-btn ui-btn-ghost h-9 w-9 shrink-0 rounded-full p-0 text-muted-foreground"
              aria-label="Insert emoji"
              title="Emoji"
              onClick={() => {
                const el = inputRef.current;
                if (!el) {
                  setContent((prev) => `${prev}🙂`);
                  return;
                }
                const start = el.selectionStart ?? content.length;
                const end = el.selectionEnd ?? content.length;
                const next = `${content.slice(0, start)}🙂${content.slice(end)}`;
                setContent(next);
                requestAnimationFrame(() => {
                  el.focus();
                  const pos = start + 2;
                  el.setSelectionRange(pos, pos);
                });
              }}
            >
              <IconEmoji className="h-5 w-5" />
            </button>

            <textarea
              ref={inputRef}
              name="content"
              rows={1}
              className="min-h-[2.25rem] flex-1 resize-none bg-transparent px-2 py-1 text-sm outline-none placeholder:text-muted-foreground"
              placeholder="Type a message"
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />

            {content.trim().length > 0 || attachment ? (
              <button
                type="submit"
                className="ui-btn ui-btn-primary h-9 w-9 shrink-0 rounded-full p-0"
                disabled={sending}
                aria-label="Send"
                title="Send"
              >
                <span className="sr-only">{sending ? "Sending" : "Send"}</span>
                <IconSend className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                className="ui-btn ui-btn-secondary h-9 w-9 shrink-0 rounded-full p-0"
                aria-label="Voice message"
                title="Voice message"
                disabled
              >
                <span className="sr-only">Voice message</span>
                <IconMic className="h-5 w-5" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
