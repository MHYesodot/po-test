"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { SubmitButton } from "@/components/SubmitButton";

type Me = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type Props = {
  me: Me;
  createPostAction: (formData: FormData) => Promise<void>;
};

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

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

const EMOJIS = ["😀", "😅", "😂", "😊", "😍", "🥳", "🤔", "👍", "👏", "🙏", "🔥", "🎉", "💡", "✅", "🚀", "💪", "❤️", "😮", "😢", "😡", "🙌", "🤝", "📌", "⭐"];

export function CreatePostWidget({ me, createPostAction }: Props) {
  const [open, setOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const [textFileName, setTextFileName] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const imagePreviewUrls = useMemo(
    () => imageFiles.map((f) => URL.createObjectURL(f)),
    [imageFiles],
  );

  const [scheduleAt, setScheduleAt] = useState("");
  const tzOffsetMinutes = useMemo(() => new Date().getTimezoneOffset(), []);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);

  function clearFiles() {
    if (imageInputRef.current) imageInputRef.current.value = "";
    if (videoInputRef.current) videoInputRef.current.value = "";
    if (textInputRef.current) textInputRef.current.value = "";
    setImageFiles([]);
    setVideoFileName(null);
    setTextFileName(null);
  }

  function closeAndReset() {
    setOpen(false);
    setEmojiOpen(false);
    setScheduleAt("");
    clearFiles();
    if (textareaRef.current) textareaRef.current.value = "";
  }

  function openComposer() {
    setOpen(true);
    setEmojiOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 0);
  }

  function handlePickImages() {
    imageInputRef.current?.click();
  }

  function handlePickVideo() {
    videoInputRef.current?.click();
  }

  function handlePickTextFile() {
    textInputRef.current?.click();
  }

  function onImagesChanged() {
    const files = Array.from(imageInputRef.current?.files ?? []);
    setImageFiles(files);
    if (files.length > 0) {
      if (videoInputRef.current) videoInputRef.current.value = "";
      if (textInputRef.current) textInputRef.current.value = "";
      setVideoFileName(null);
      setTextFileName(null);
      openComposer();
    }
  }

  function onVideoChanged() {
    const file = (videoInputRef.current?.files ?? [])[0] ?? null;
    setVideoFileName(file?.name ?? null);
    if (file) {
      if (imageInputRef.current) imageInputRef.current.value = "";
      if (textInputRef.current) textInputRef.current.value = "";
      setImageFiles([]);
      setTextFileName(null);
      openComposer();
    }
  }

  function onTextChanged() {
    const file = (textInputRef.current?.files ?? [])[0] ?? null;
    setTextFileName(file?.name ?? null);
    if (file) {
      if (imageInputRef.current) imageInputRef.current.value = "";
      if (videoInputRef.current) videoInputRef.current.value = "";
      setImageFiles([]);
      setVideoFileName(null);
      openComposer();
    }
  }

  useEffect(() => {
    return () => {
      for (const u of imagePreviewUrls) URL.revokeObjectURL(u);
    };
  }, [imagePreviewUrls]);

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + emoji + el.value.slice(end);
    el.value = next;
    const caret = start + emoji.length;
    el.setSelectionRange(caret, caret);
    el.focus();
  }

  // Close the emoji popover on outside click when composer is open.
  useEffect(() => {
    if (!open || !emojiOpen) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-emoji-root='true']")) return;
      setEmojiOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, emojiOpen]);

  return (
    <section className="ui-card-padded">
      {/* These inputs must exist even before opening the composer so we can pick files first. */}
      <input
        ref={imageInputRef}
        form="create-post-form"
        name="imageFiles"
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={onImagesChanged}
      />
      <input
        ref={videoInputRef}
        form="create-post-form"
        name="videoFile"
        type="file"
        accept="video/*"
        className="sr-only"
        onChange={onVideoChanged}
      />
      <input
        ref={textInputRef}
        form="create-post-form"
        name="textFile"
        type="file"
        accept="text/*,.txt,.md"
        className="sr-only"
        onChange={onTextChanged}
      />

      <div className="flex items-center gap-3">
        <Avatar me={me} />
        <button
          type="button"
          className="flex-1 rounded-full border border-input bg-background px-4 py-3 text-left text-sm text-muted-foreground transition-colors hover:bg-muted"
          onClick={openComposer}
        >
          Write a post…
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="ui-btn ui-btn-secondary" onClick={handlePickVideo}>
          Video
        </button>
        <button type="button" className="ui-btn ui-btn-secondary" onClick={handlePickImages}>
          Image
        </button>
        <button type="button" className="ui-btn ui-btn-secondary" onClick={handlePickTextFile}>
          Text file
        </button>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Create post"
          onClick={closeAndReset}
        >
          <div
            className="w-full max-w-2xl rounded-lg border border-border/60 bg-card p-4 shadow-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar me={me} />
                <div>
                  <div className="font-semibold">{me.name ?? me.username}</div>
                  <div className="text-sm text-muted-foreground">@{me.username}</div>
                </div>
              </div>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={closeAndReset}>
                Close
              </button>
            </div>

            <form id="create-post-form" action={createPostAction} className="mt-4 grid gap-3">
              <input type="hidden" name="visibility" value="PUBLIC" />
              <input type="hidden" name="tzOffsetMinutes" value={String(tzOffsetMinutes)} />

              <label className="grid gap-1">
                <span className="text-sm font-medium">Post</span>
                <textarea
                  ref={textareaRef}
                  name="content"
                  rows={6}
                  className="ui-textarea"
                  placeholder="What do you want to share?"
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
                            className={cn(
                              "h-8 w-8 rounded-md text-lg transition-colors",
                              "hover:bg-muted",
                            )}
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

                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span>Schedule</span>
                  <input
                    type="datetime-local"
                    name="scheduleAt"
                    className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
                    value={scheduleAt}
                    onChange={(e) => setScheduleAt(e.target.value)}
                  />
                </label>
              </div>

              {imageFiles.length || videoFileName || textFileName ? (
                <div className="ui-card-padded bg-muted/40">
                  <div className="text-sm font-medium">Attached</div>
                  {imageFiles.length ? (
                    <div className="mt-2">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {imagePreviewUrls.map((url) => (
                          <div key={url} className="relative rounded-md border border-border bg-card">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt="" className="h-28 w-full rounded-md object-cover" />
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 text-sm text-muted-foreground">
                        {imageFiles.length} image{imageFiles.length === 1 ? "" : "s"}
                        <button
                          type="button"
                          className="ml-2 ui-link"
                          onClick={() => {
                            if (imageInputRef.current) imageInputRef.current.value = "";
                            setImageFiles([]);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {videoFileName ? (
                    <div className="mt-1 text-sm text-muted-foreground">
                      Video: {videoFileName}
                      <button
                        type="button"
                        className="ml-2 ui-link"
                        onClick={() => {
                          if (videoInputRef.current) videoInputRef.current.value = "";
                          setVideoFileName(null);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                  {textFileName ? (
                    <div className="mt-1 text-sm text-muted-foreground">
                      Text file: {textFileName}
                      <button
                        type="button"
                        className="ml-2 ui-link"
                        onClick={() => {
                          if (textInputRef.current) textInputRef.current.value = "";
                          setTextFileName(null);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2">
                <button type="button" className="ui-btn ui-btn-secondary" onClick={closeAndReset}>
                  Cancel
                </button>
                <SubmitButton className="ui-btn ui-btn-primary" pendingText="Posting…">
                  Post
                </SubmitButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
