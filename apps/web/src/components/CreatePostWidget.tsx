"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Avatar } from "@/components/Avatar";
import { EmojiPicker } from "@/components/EmojiPicker";
import { SubmitButton } from "@/components/SubmitButton";

type Me = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type Props = {
  me: Me;
  createPostAction: (formData: FormData) => Promise<void>;
  showInline?: boolean;
  listenForOpenEvent?: boolean;
  formId?: string;
};

type MentionUser = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type HashtagTopic = {
  name: string;
  slug: string;
};

type Trigger = "@" | "#";

function extractHashtags(text: string): string[] {
  const set = new Set<string>();
  const re = /(^|\s)#([\p{L}\p{N}_-]{1,50})/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const tag = (m[2] ?? "").trim();
    if (tag) set.add(tag);
  }
  return Array.from(set).slice(0, 20);
}

function getActiveTrigger(text: string, caret: number): { trigger: Trigger; query: string; start: number } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  const hash = before.lastIndexOf("#");
  const idx = Math.max(at, hash);
  if (idx < 0) return null;
  const trigger = before[idx] as Trigger;
  if (trigger !== "@" && trigger !== "#") return null;

  const prev = idx > 0 ? before[idx - 1] : "";
  if (prev && !/\s|\(|\[|\{|\.|,|!|\?|:|;|\n|\r|\t/.test(prev)) return null;

  const query = before.slice(idx + 1);
  if (query.length === 0) return { trigger, query: "", start: idx };
  if (/\s/.test(query)) return null;
  return { trigger, query, start: idx };
}

export function CreatePostWidget({
  me,
  createPostAction,
  showInline = true,
  listenForOpenEvent = false,
  formId = "create-post-form",
}: Props) {
  const [open, setOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const [topicsValue, setTopicsValue] = useState("");
  const [activeTrigger, setActiveTrigger] = useState<{
    trigger: Trigger;
    query: string;
    start: number;
  } | null>(null);
  const [mentionUsers, setMentionUsers] = useState<MentionUser[]>([]);
  const [hashtagTopics, setHashtagTopics] = useState<HashtagTopic[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const suggestAbortRef = useRef<AbortController | null>(null);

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
    setSuggestOpen(false);
    setActiveTrigger(null);
    setMentionUsers([]);
    setHashtagTopics([]);
    setScheduleAt("");
    clearFiles();
    if (textareaRef.current) textareaRef.current.value = "";
    setTopicsValue("");
  }

  function openComposer() {
    setOpen(true);
    setEmojiOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 0);
  }

  useEffect(() => {
    if (!listenForOpenEvent) return;

    const handler = () => {
      openComposer();
    };
    window.addEventListener("pn:open-create-post", handler as EventListener);
    return () => window.removeEventListener("pn:open-create-post", handler as EventListener);
  }, [listenForOpenEvent]);

  function replaceRange(start: number, end: number, insert: string) {
    const el = textareaRef.current;
    if (!el) return;
    const next = el.value.slice(0, start) + insert + el.value.slice(end);
    el.value = next;
    const caret = start + insert.length;
    el.setSelectionRange(caret, caret);
    el.focus();
    setTopicsValue(extractHashtags(next).join("\n"));
  }

  function insertAtCaret(prefix: string) {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    replaceRange(start, end, prefix);
  }

  async function fetchSuggestions(trigger: Trigger, q: string) {
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;

    try {
      if (trigger === "@") {
        const res = await fetch(`/api/users/mentions?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { users?: MentionUser[] };
        setMentionUsers(Array.isArray(data.users) ? data.users : []);
      } else {
        const res = await fetch(`/api/topics/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { topics?: HashtagTopic[] };
        setHashtagTopics(Array.isArray(data.topics) ? data.topics : []);
      }
    } catch (e) {
      if ((e as { name?: string })?.name !== "AbortError") {
        // best-effort
      }
    }
  }

  function handleComposerChange() {
    const el = textareaRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? el.value.length;
    const text = el.value;
    setTopicsValue(extractHashtags(text).join("\n"));

    const trig = getActiveTrigger(text, caret);
    if (!trig) {
      setActiveTrigger(null);
      setSuggestOpen(false);
      return;
    }

    const q = trig.query.trim();
    setActiveTrigger({ trigger: trig.trigger, query: q, start: trig.start });
    if (q.length === 0) {
      if (trig.trigger === "@") {
        setSuggestOpen(true);
        void fetchSuggestions(trig.trigger, "");
        return;
      }

      setMentionUsers([]);
      setHashtagTopics([]);
      setSuggestOpen(false);
      return;
    }

    setSuggestOpen(true);
    void fetchSuggestions(trig.trigger, q);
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

  return (
    <section className={showInline ? "ui-card-padded" : undefined}>
      {/* These inputs must exist even before opening the composer so we can pick files first. */}
      <div className={showInline ? undefined : "sr-only"}>
        <input
          ref={imageInputRef}
          form={formId}
          name="imageFiles"
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={onImagesChanged}
        />
        <input
          ref={videoInputRef}
          form={formId}
          name="videoFile"
          type="file"
          accept="video/*"
          className="sr-only"
          onChange={onVideoChanged}
        />
        <input
          ref={textInputRef}
          form={formId}
          name="textFile"
          type="file"
          accept="text/*,.txt,.md"
          className="sr-only"
          onChange={onTextChanged}
        />
      </div>

      {showInline ? (
        <>
          <div className="flex items-center gap-3">
            <Avatar user={me} />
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
        </>
      ) : null}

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
                <Avatar user={me} />
                <div>
                  <div className="font-semibold">{me.name ?? me.username}</div>
                  <div className="text-sm text-muted-foreground">@{me.username}</div>
                </div>
              </div>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={closeAndReset}>
                <span aria-hidden="true" className="mr-2">
                  ✖
                </span>
                <span>Close</span>
              </button>
            </div>

            <form id={formId} action={createPostAction} className="mt-4 grid gap-3">
              <input type="hidden" name="visibility" value="PUBLIC" />
              <input type="hidden" name="tzOffsetMinutes" value={String(tzOffsetMinutes)} />
              <input type="hidden" name="topics" value={topicsValue} />

              <label className="grid gap-1">
                <span className="text-sm font-medium">Post</span>
                <textarea
                  ref={textareaRef}
                  name="content"
                  rows={6}
                  className="ui-textarea"
                  placeholder="What do you want to share?"
                  onChange={handleComposerChange}
                  onKeyUp={handleComposerChange}
                />
              </label>

              {suggestOpen && activeTrigger ? (
                <div className="ui-card overflow-hidden border-border/60">
                  <div className="max-h-64 overflow-auto">
                    {activeTrigger.trigger === "@"
                      ? mentionUsers.map((u) => (
                          <button
                            key={u.username}
                            type="button"
                            className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                            onClick={() => {
                              const el = textareaRef.current;
                              if (!el) return;
                              const caret = el.selectionStart ?? el.value.length;
                              replaceRange(activeTrigger.start, caret, `@${u.username} `);
                              setSuggestOpen(false);
                              setActiveTrigger(null);
                            }}
                          >
                            <Avatar user={u} size="sm" alt={u.name ?? u.username} />
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{u.name ?? u.username}</span>
                              <span className="block truncate text-xs text-muted-foreground">@{u.username}</span>
                            </span>
                          </button>
                        ))
                      : hashtagTopics.map((t) => (
                          <button
                            key={t.slug}
                            type="button"
                            className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                            onClick={() => {
                              const el = textareaRef.current;
                              if (!el) return;
                              const caret = el.selectionStart ?? el.value.length;
                              replaceRange(activeTrigger.start, caret, `#${t.slug} `);
                              setSuggestOpen(false);
                              setActiveTrigger(null);
                            }}
                          >
                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-card text-sm font-semibold">
                              #
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{t.name}</span>
                              <span className="block truncate text-xs text-muted-foreground">#{t.slug}</span>
                            </span>
                          </button>
                        ))}

                    {activeTrigger.trigger === "@" && mentionUsers.length === 0 ? (
                      <div className="px-3 py-2 text-sm text-muted-foreground">No matches</div>
                    ) : null}
                    {activeTrigger.trigger === "#" && hashtagTopics.length === 0 ? (
                      <div className="px-3 py-2 text-sm text-muted-foreground">No matches</div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <EmojiPicker open={emojiOpen} onOpenChange={setEmojiOpen} onPick={insertEmoji} />

                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  onClick={() => {
                    insertAtCaret("@");
                    setTimeout(handleComposerChange, 0);
                  }}
                >
                  <span aria-hidden="true" className="mr-2">
                    @
                  </span>
                  <span>Mention</span>
                </button>

                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  onClick={() => {
                    insertAtCaret("#");
                    setTimeout(handleComposerChange, 0);
                  }}
                >
                  <span aria-hidden="true" className="mr-2">
                    #
                  </span>
                  <span>Hashtag</span>
                </button>

                <button type="button" className="ui-btn ui-btn-secondary" onClick={handlePickImages}>
                  <span aria-hidden="true" className="mr-2">
                    🖼️
                  </span>
                  <span>Image</span>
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
                          <span aria-hidden="true" className="mr-1">
                            ✖
                          </span>
                          <span>Remove</span>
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
                        <span aria-hidden="true" className="mr-1">
                          ✖
                        </span>
                        <span>Remove</span>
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
                        <span aria-hidden="true" className="mr-1">
                          ✖
                        </span>
                        <span>Remove</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2">
                <button type="button" className="ui-btn ui-btn-secondary" onClick={closeAndReset}>
                  <span aria-hidden="true" className="mr-2">
                    ✖
                  </span>
                  <span>Cancel</span>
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
