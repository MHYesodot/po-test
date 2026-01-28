"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { SubmitButton } from "@/components/SubmitButton";

type Me = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

function Avatar({ me }: { me: Me }) {
  const initial = (me.name ?? me.username ?? "?").trim().slice(0, 1).toUpperCase();
  if (me.avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={me.avatarUrl} alt="Profile" className="h-10 w-10 rounded-full object-cover" />;
  }
  return (
    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border/60 bg-muted text-sm font-medium">
      {initial}
    </div>
  );
}

type Props = {
  me: Me;
  postId: string;
  returnTo: string;
  initialContent: string;
  initialImageUrls: string[];
  action: (formData: FormData) => Promise<void>;
};

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

const EMOJIS = [
  "😀",
  "😅",
  "😂",
  "😊",
  "😍",
  "🥳",
  "🤔",
  "👍",
  "👏",
  "🙏",
  "🔥",
  "🎉",
  "💡",
  "✅",
  "🚀",
  "💪",
  "❤️",
  "😮",
  "😢",
  "😡",
  "🙌",
  "🤝",
  "📌",
  "⭐",
];

function setInputFiles(input: HTMLInputElement | null, files: File[]) {
  if (!input) return;
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  input.files = dt.files;
}

export function EditPostComposer({ me, postId, returnTo, initialContent, initialImageUrls, action }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const [emojiOpen, setEmojiOpen] = useState(false);
  const [keptImageUrls, setKeptImageUrls] = useState<string[]>(initialImageUrls);
  const [newImageFiles, setNewImageFiles] = useState<File[]>([]);
  const newImageUrls = useMemo(
    () => newImageFiles.map((f) => URL.createObjectURL(f)),
    [newImageFiles],
  );

  const remainingSlots = useMemo(
    () => Math.max(0, 10 - (keptImageUrls.length + newImageFiles.length)),
    [keptImageUrls.length, newImageFiles.length],
  );

  useEffect(() => {
    textareaRef.current?.focus();
    const el = textareaRef.current;
    if (!el) return;
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // no-op
    }
  }, []);

  useEffect(() => {
    if (!emojiOpen) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-emoji-root='true']")) return;
      setEmojiOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [emojiOpen]);

  useEffect(() => {
    return () => {
      for (const u of newImageUrls) URL.revokeObjectURL(u);
    };
  }, [newImageUrls]);

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + emoji + el.value.slice(end);
    el.value = next;
    const caret = start + emoji.length;
    try {
      el.setSelectionRange(caret, caret);
    } catch {
      // no-op
    }
    el.focus();
  }

  function handlePickImages() {
    imageInputRef.current?.click();
  }

  function onImagesChanged() {
    const input = imageInputRef.current;
    const picked = Array.from(input?.files ?? []);
    if (picked.length === 0) return;

    const allowed = picked.slice(0, remainingSlots);
    const nextFiles = [...newImageFiles, ...allowed].slice(0, 10);
    setNewImageFiles(nextFiles);
    setInputFiles(input, nextFiles);
  }

  function removeKeptImage(url: string) {
    setKeptImageUrls((prev) => prev.filter((x) => x !== url));
  }

  function removeNewImageAt(index: number) {
    const nextFiles = newImageFiles.filter((_, i) => i !== index);
    setNewImageFiles(nextFiles);
    setInputFiles(imageInputRef.current, nextFiles);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Edit post"
    >
      <div className="w-full max-w-2xl rounded-lg border border-border/60 bg-card p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Avatar me={me} />
            <div>
              <div className="font-semibold">{me.name ?? me.username}</div>
              <div className="text-sm text-muted-foreground">@{me.username}</div>
            </div>
          </div>
          <a className="ui-btn ui-btn-secondary" href={returnTo}>
            Close
          </a>
        </div>

        <form action={action} className="mt-4 grid gap-3">
          <input type="hidden" name="postId" value={postId} />
          <input type="hidden" name="returnTo" value={returnTo} />

          <input
            ref={imageInputRef}
            name="imageFiles"
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={onImagesChanged}
          />

          {keptImageUrls.map((u) => (
            <input key={u} type="hidden" name="keepImageUrls" value={u} />
          ))}

          <label className="grid gap-1">
            <span className="text-sm font-medium">Post</span>
            <textarea
              ref={textareaRef}
              name="content"
              rows={6}
              className="ui-textarea"
              defaultValue={initialContent}
              placeholder="What do you want to share?"
              required
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative" data-emoji-root="true">
              <button
                type="button"
                className="ui-btn ui-btn-secondary"
                onClick={() => setEmojiOpen((v) => !v)}
                aria-expanded={emojiOpen}
              >
                Emoji
              </button>

              {emojiOpen ? (
                <div className="absolute left-0 top-full z-10 mt-2 w-64 rounded-lg border border-border/60 bg-card p-2 shadow-sm">
                  <div className="grid grid-cols-8 gap-1">
                    {EMOJIS.map((e) => (
                      <button
                        key={e}
                        type="button"
                        className={cn("h-8 w-8 rounded-md text-lg transition-colors", "hover:bg-muted")}
                        onClick={() => insertEmoji(e)}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <button type="button" className="ui-btn ui-btn-secondary" onClick={handlePickImages}>
              Image
            </button>
          </div>

          {(keptImageUrls.length > 0 || newImageUrls.length > 0) ? (
            <div className="ui-card-padded bg-muted/40">
              <div className="text-sm font-medium">Images</div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {keptImageUrls.map((url) => (
                  <div key={url} className="relative rounded-md border border-border bg-card">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="h-28 w-full rounded-md object-cover" />
                    <button
                      type="button"
                      className="absolute right-1 top-1 ui-btn ui-btn-secondary px-2 py-1 text-xs"
                      onClick={() => removeKeptImage(url)}
                    >
                      Remove
                    </button>
                  </div>
                ))}

                {newImageUrls.map((url, idx) => (
                  <div key={url} className="relative rounded-md border border-border bg-card">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="h-28 w-full rounded-md object-cover" />
                    <button
                      type="button"
                      className="absolute right-1 top-1 ui-btn ui-btn-secondary px-2 py-1 text-xs"
                      onClick={() => removeNewImageAt(idx)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              {remainingSlots === 0 ? (
                <div className="mt-2 text-xs text-muted-foreground">Max 10 images</div>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <a className="ui-btn ui-btn-secondary" href={returnTo}>
              Cancel
            </a>
            <SubmitButton className="ui-btn ui-btn-primary" pendingText="Saving…">
              Save
            </SubmitButton>
          </div>
        </form>
      </div>
    </div>
  );
}
