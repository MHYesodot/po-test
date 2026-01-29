"use client";

import { useEffect, useMemo, useRef, useState } from "react";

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
  const didInitialScrollRef = useRef(false);
  const [locallyRead, setLocallyRead] = useState(() => new Set<string>());
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [localMessages, setLocalMessages] = useState<Message[]>(() => messages);

  useEffect(() => {
    setLocalMessages(messages);
  }, [messages]);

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

  function scrollToBottom() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    scroller.scrollTop = scroller.scrollHeight;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || sending) return;

    const tempId = `temp:${Date.now()}:${Math.random().toString(16).slice(2)}`;
    const optimistic: Message = {
      id: tempId,
      senderId: meId,
      recipientId: other.id,
      content: trimmed,
      createdAt: new Date().toISOString(),
      readAt: null,
    };

    setContent("");
    setLocalMessages((prev) => [...prev, optimistic]);
    requestAnimationFrame(scrollToBottom);

    setSending(true);
    try {
      const res = await fetch("/api/messages/send", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ recipientId: other.id, content: trimmed }),
      });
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
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-auto rounded-lg border border-border/60 bg-card p-3">
        {localMessages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages yet. Say hi.</p>
        ) : (
          localMessages.map((m) => {
            const mine = m.senderId === meId;
            const effectiveReadAt = m.readAt ?? (locallyRead.has(m.id) ? new Date().toISOString() : null);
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
                  <div className="whitespace-pre-wrap">{m.content}</div>
                  <div
                    className={
                      mine ? "mt-1 text-[10px] text-primary-foreground/80" : "mt-1 text-[10px] text-muted-foreground"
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

      <div className="sticky bottom-0 z-10 mt-3 rounded-lg border border-border/60 bg-background p-3">
        <form className="space-y-2" onSubmit={handleSubmit}>
          <div className="relative">
            <textarea
              name="content"
              rows={3}
              required
              className="ui-textarea pr-14"
              placeholder="Write a message…"
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />

            {content.trim().length > 0 ? (
              <button
                type="submit"
                className="absolute bottom-2 right-2 ui-btn ui-btn-primary px-3"
                disabled={sending}
              >
                {sending ? "Sending…" : "Send"}
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
