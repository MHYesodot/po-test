"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Avatar } from "@/components/Avatar";
import { EmojiPicker } from "@/components/EmojiPicker";
import { ImagePreviewGrid } from "@/components/ImagePreviewGrid";
import { SubmitButton } from "@/components/SubmitButton";
import { setInputFiles } from "@/lib/fileInput";

type Me = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type Props = {
  me: Me;
  postId: string;
  returnTo: string;
  initialContent: string;
  initialImageUrls: string[];
  action: (formData: FormData) => Promise<void>;
};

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
            <Avatar user={me} />
            <div>
              <div className="font-semibold">{me.name ?? me.username}</div>
              <div className="text-sm text-muted-foreground">@{me.username}</div>
            </div>
          </div>
          <a className="ui-btn ui-btn-secondary" href={returnTo}>
            <span aria-hidden="true" className="mr-2">
              ✖
            </span>
            <span>Close</span>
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
            <EmojiPicker open={emojiOpen} onOpenChange={setEmojiOpen} onPick={insertEmoji} />

            <button type="button" className="ui-btn ui-btn-secondary" onClick={handlePickImages}>
              <span aria-hidden="true" className="mr-2">
                🖼️
              </span>
              <span>Image</span>
            </button>
          </div>

          <ImagePreviewGrid
            keptUrls={keptImageUrls}
            newPreviewUrls={newImageUrls}
            onRemoveKept={removeKeptImage}
            onRemoveNewAt={removeNewImageAt}
            footerText={remainingSlots === 0 ? "Max 10 images" : null}
          />

          <div className="flex items-center justify-end gap-2">
            <a className="ui-btn ui-btn-secondary" href={returnTo}>
              <span aria-hidden="true" className="mr-2">
                ✖
              </span>
              <span>Cancel</span>
            </a>
            <SubmitButton className="ui-btn ui-btn-primary" pendingText="Saving…">
              <span aria-hidden="true" className="mr-2">
                💾
              </span>
              <span>Save</span>
            </SubmitButton>
          </div>
        </form>
      </div>
    </div>
  );
}
