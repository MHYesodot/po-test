"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { connectRealtime } from "@/lib/realtimeClient";
import { Avatar } from "@/components/Avatar";
import { toPublicMediaUrl } from "@/lib/mediaUrl";

function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function formatTimeHM(iso: string) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function formatDayChip(iso: string) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function ymdKey(iso: string) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function MessageTicks({ status }: { status: "pending" | "sent" | "read" }) {
  const text = status === "pending" ? "✓" : "✓✓";
  const cls = status === "read" ? "text-primary" : "text-foreground/60";
  return (
    <span
      className={`text-[12px] font-semibold leading-none ${cls}`}
      aria-label={status === "read" ? "Read" : "Sent"}
    >
      {text}
    </span>
  );
}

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

function IconPlay({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M8 5.5v13l11-6.5-11-6.5Z" />
    </svg>
  );
}

function IconPause({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M7 5h3v14H7V5Zm7 0h3v14h-3V5Z" />
    </svg>
  );
}

function IconTrash({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 11v6M14 11v6" />
    </svg>
  );
}

function IconCamera({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 7a2 2 0 0 1 2-2h2l1-1h6l1 1h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
    </svg>
  );
}

function IconSwitchCamera({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M20 7h-3l-1-1H8L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.5 12.5a3.5 3.5 0 0 1 6.1-2.3"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 8.5v2.6h-2.6" />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14.5 15.5a3.5 3.5 0 0 1-6.1 2.3"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 19.5v-2.6h2.6" />
    </svg>
  );
}

async function canvasToJpegFile(canvas: HTMLCanvasElement, nameBase: string) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("toBlob failed"));
      },
      "image/jpeg",
      0.9,
    );
  });
  return new File([blob], `${nameBase}.jpg`, { type: blob.type || "image/jpeg" });
}

function safeFilename(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return "image";
  // Keep it simple and filesystem-safe.
  return trimmed.replace(/[\u0000-\u001F\u007F<>:"/\\|?*]+/g, "-");
}

function extFromMime(mime: string) {
  const m = mime.toLowerCase();
  if (m.includes("png")) return "png";
  if (m.includes("webp")) return "webp";
  if (m.includes("gif")) return "gif";
  return "jpg";
}

async function fetchImageAsFile(params: { url: string; name: string | null; mime: string | null }) {
  const res = await fetch(params.url, { cache: "no-store" });
  if (!res.ok) throw new Error("fetch failed");
  const blob = await res.blob();
  const type = blob.type || params.mime || "image/jpeg";
  const ext = extFromMime(type);
  const base = params.name ? safeFilename(params.name.replace(/\.[a-z0-9]+$/i, "")) : `image-${Date.now()}`;
  const filename = `${base}.${ext}`;
  return new File([blob], filename, { type });
}

function ImageLightboxModal({
  open,
  image,
  onClose,
}: {
  open: boolean;
  image: { url: string; name: string | null; mime: string | null } | null;
  onClose: () => void;
}) {
  type ShareUser = { username: string; name: string | null; avatarUrl: string | null };
  type ShareSpace = { slug: string; name: string; type: "GROUP" | "PAGE"; avatarUrl: string | null };

  const [mode, setMode] = useState<"view" | "share">("view");
  const [tab, setTab] = useState<"users" | "groups">("users");
  const [busy, setBusy] = useState<null | "download" | "system" | "forward" | "copy">(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sentInfo, setSentInfo] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [userSuggestions, setUserSuggestions] = useState<ShareUser[]>([]);
  const [spaceSuggestions, setSpaceSuggestions] = useState<ShareSpace[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<ShareUser[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<ShareSpace | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const imageValue = image;

  useEffect(() => {
    if (!open) return;
    setMode("view");
    setTab("users");
    setBusy(null);
    setError(null);
    setCopied(false);
    setSentInfo(null);
    setQuery("");
    setUserSuggestions([]);
    setSpaceSuggestions([]);
    setSelectedUsers([]);
    setSelectedSpace(null);
  }, [open, image?.url]);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);

  function displayName(u: { username: string; name: string | null }) {
    return (u.name ?? u.username).trim();
  }

  useEffect(() => {
    abortRef.current?.abort();

    if (!open || !imageValue || mode !== "share") return;
    const q = query.trim();
    if (q.length === 0) {
      setUserSuggestions([]);
      setSpaceSuggestions([]);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    const handle = window.setTimeout(async () => {
      try {
        if (tab === "users") {
          const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`, {
            signal: controller.signal,
            headers: { accept: "application/json" },
            cache: "no-store",
          });
          if (!res.ok) {
            setUserSuggestions([]);
            return;
          }
          const data = (await res.json()) as { users?: ShareUser[] };
          const selected = new Set(selectedUsers.map((u) => u.username));
          setUserSuggestions((data.users ?? []).filter((u) => !selected.has(u.username)));
        } else {
          const res = await fetch(`/api/spaces/search?q=${encodeURIComponent(q)}`, {
            signal: controller.signal,
            headers: { accept: "application/json" },
            cache: "no-store",
          });
          if (!res.ok) {
            setSpaceSuggestions([]);
            return;
          }
          const data = (await res.json()) as { spaces?: ShareSpace[] };
          setSpaceSuggestions(data.spaces ?? []);
        }
      } catch (e) {
        if ((e as { name?: string })?.name !== "AbortError") {
          if (tab === "users") setUserSuggestions([]);
          else setSpaceSuggestions([]);
        }
      }
    }, 150);

    return () => {
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [open, mode, tab, query, selectedUsers, imageValue]);

  if (!open || !imageValue) return null;

  const img = imageValue;

  async function download() {
    setError(null);
    setBusy("download");
    try {
      const file = await fetchImageAsFile(img);
      const objUrl = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch {
      setError("לא הצלחתי להוריד את התמונה");
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    setError(null);
    setBusy("copy");
    try {
      const nav = navigator as unknown as {
        clipboard?: { writeText?: (t: string) => Promise<void> };
      };
      if (nav.clipboard?.writeText) {
        await nav.clipboard.writeText(img.url);
        setCopied(true);
        return;
      }

      setError("הדפדפן לא תומך בהעתקת קישור");
    } catch {
      // User cancel etc.
    } finally {
      setBusy(null);
    }
  }

  async function sendViaDevice() {
    setError(null);
    setBusy("system");
    try {
      const nav = navigator as unknown as {
        share?: (data: { title?: string; text?: string; url?: string; files?: File[] }) => Promise<void>;
        canShare?: (data: { files?: File[] }) => boolean;
        clipboard?: { writeText?: (t: string) => Promise<void> };
      };

      if (nav.share) {
        // Prefer sharing the actual file when supported.
        try {
          const file = await fetchImageAsFile(img);
          if (nav.canShare?.({ files: [file] })) {
            await nav.share({ title: img.name ?? "Image", files: [file] });
            return;
          }
        } catch {
          // ignore and fall back
        }

        await nav.share({ title: img.name ?? "Image", url: img.url });
        return;
      }

      // Fallback: copy link.
      if (nav.clipboard?.writeText) {
        await nav.clipboard.writeText(img.url);
        setCopied(true);
        setError("שיתוף מערכת לא זמין במכשיר הזה; העתקתי קישור");
        return;
      }

      setError("שיתוף מערכת לא זמין במכשיר הזה");
    } catch {
      // User cancel etc.
    } finally {
      setBusy(null);
    }
  }

  async function forwardInApp() {
    setError(null);
    setSentInfo(null);

    const mime = img.mime || "image/jpeg";
    if (!img.url || !mime.startsWith("image/")) {
      setError("לא ניתן לשתף את הקובץ הזה");
      return;
    }

    if (tab === "users" && selectedUsers.length === 0) {
      setError("בחר לפחות משתמש אחד");
      return;
    }

    if (tab === "groups" && !selectedSpace) {
      setError("בחר קבוצה");
      return;
    }

    setBusy("forward");
    try {
      const form = new FormData();
      if (tab === "users") {
        form.set("recipients", selectedUsers.map((u) => u.username).join(","));
      } else if (selectedSpace) {
        form.set("spaceSlug", selectedSpace.slug);
      }
      form.set("attachmentUrl", img.url);
      form.set("attachmentName", img.name ?? "");
      form.set("attachmentMime", mime);

      const res = await fetch("/api/messages/forward", {
        method: "POST",
        headers: { accept: "application/json" },
        body: form,
      });
      if (!res.ok) throw new Error("forward failed");
      const data = (await res.json()) as { ok?: boolean; sent?: number };
      if (!data?.ok) throw new Error("forward failed");
      const n = Number(data.sent ?? 0);
      setSentInfo(n > 0 ? `נשלח ל-${n} נמענים` : "נשלח");
      setMode("view");
      setQuery("");
      setUserSuggestions([]);
      setSpaceSuggestions([]);
      setSelectedUsers([]);
      setSelectedSpace(null);
    } catch {
      setError("לא הצלחתי לשתף בתוך האפליקציה");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Image"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-lg border border-border/60 bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
          <div className="min-w-0 truncate text-sm text-muted-foreground">{img.name ?? "תמונה"}</div>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>
            <span aria-hidden="true" className="mr-2">
              ✖
            </span>
            <span>Close</span>
          </button>
        </div>

        {error ? (
          <div className="border-b border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">{error}</div>
        ) : null}

        {copied ? (
          <div className="border-b border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">הקישור הועתק</div>
        ) : null}

        {sentInfo ? (
          <div className="border-b border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">{sentInfo}</div>
        ) : null}

        <div className="bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={img.url}
            alt={img.name ?? "Image"}
            className={mode === "share" ? "max-h-[35vh] w-full object-contain" : "max-h-[75vh] w-full object-contain"}
          />
        </div>

        {mode === "share" ? (
          <div className="border-t border-border/60 bg-card px-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex overflow-hidden rounded-full border border-border/60 bg-background">
                <button
                  type="button"
                  className={tab === "users" ? "px-3 py-1.5 text-sm bg-muted" : "px-3 py-1.5 text-sm"}
                  onClick={() => {
                    setTab("users");
                    setQuery("");
                    setUserSuggestions([]);
                  }}
                >
                  משתמשים
                </button>
                <button
                  type="button"
                  className={tab === "groups" ? "px-3 py-1.5 text-sm bg-muted" : "px-3 py-1.5 text-sm"}
                  onClick={() => {
                    setTab("groups");
                    setQuery("");
                    setSpaceSuggestions([]);
                  }}
                >
                  קבוצות
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  disabled={busy !== null}
                  onClick={() => void copyLink()}
                >
                  {busy === "copy" ? "מעתיק…" : "העתק קישור"}
                </button>
                <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setMode("view")}>Back</button>
              </div>
            </div>

            <div className="mt-3">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tab === "users" ? "חפש משתמשים…" : "חפש קבוצות…"}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>

            {tab === "users" ? (
              <>
                {selectedUsers.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedUsers.map((u) => (
                      <button
                        key={u.username}
                        type="button"
                        className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background px-3 py-1 text-sm"
                        onClick={() => setSelectedUsers((xs) => xs.filter((x) => x.username !== u.username))}
                        title="Remove"
                      >
                        {u.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={u.avatarUrl} alt={displayName(u)} className="h-5 w-5 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full border border-border/60 bg-muted text-[10px] font-medium">
                            {displayName(u).slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span>{displayName(u)}</span>
                        <span className="text-muted-foreground">×</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                {userSuggestions.length ? (
                  <div className="mt-3 max-h-64 overflow-auto rounded-md border border-border/60 bg-background">
                    {userSuggestions.map((u) => (
                      <button
                        key={u.username}
                        type="button"
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted"
                        onClick={() => {
                          setSelectedUsers((xs) => [...xs, u].slice(0, 25));
                          setQuery("");
                          setUserSuggestions([]);
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {u.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={u.avatarUrl} alt={displayName(u)} className="h-7 w-7 rounded-full object-cover" />
                          ) : (
                            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border/60 bg-muted text-[11px] font-medium">
                              {displayName(u).slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{displayName(u)}</span>
                            <span className="block truncate text-xs text-muted-foreground">@{u.username}</span>
                          </span>
                        </span>
                        <span className="text-sm text-muted-foreground">הוסף</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <>
                {selectedSpace ? (
                  <div className="mt-3 rounded-md border border-border/60 bg-background px-3 py-2 text-sm">
                    <div className="font-medium">{selectedSpace.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {selectedSpace.type === "GROUP" ? "קבוצה" : "דף"} · /spaces/{selectedSpace.slug}
                    </div>
                    <button
                      type="button"
                      className="ui-link mt-2"
                      onClick={() => setSelectedSpace(null)}
                    >
                      שנה בחירה
                    </button>
                  </div>
                ) : null}

                {spaceSuggestions.length ? (
                  <div className="mt-3 max-h-64 overflow-auto rounded-md border border-border/60 bg-background">
                    {spaceSuggestions.map((s) => (
                      <button
                        key={s.slug}
                        type="button"
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted"
                        onClick={() => {
                          setSelectedSpace(s);
                          setQuery("");
                          setSpaceSuggestions([]);
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {s.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={s.avatarUrl} alt={s.name} className="h-7 w-7 rounded-full object-cover" />
                          ) : (
                            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border/60 bg-muted text-[11px] font-medium">
                              {s.name.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{s.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {s.type === "GROUP" ? "Group" : "Page"} · {s.slug}
                            </span>
                          </span>
                        </span>
                        <span className="text-sm text-muted-foreground">בחר</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                disabled={busy !== null || (tab === "users" ? selectedUsers.length === 0 : !selectedSpace)}
                onClick={() => void forwardInApp()}
              >
                {busy === "forward" ? "שולח…" : "שתף"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2 px-3 py-3">
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              disabled={busy !== null}
              onClick={() => void download()}
            >
              {busy === "download" ? "מוריד…" : "הורד"}
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              disabled={busy !== null}
              onClick={() => setMode("share")}
            >
              שיתוף
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              disabled={busy !== null}
              onClick={() => void sendViaDevice()}
              title="Send via device"
            >
              {busy === "system" ? "פותח…" : "שלח"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CameraCaptureModal({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  function stopStream() {
    const s = streamRef.current;
    streamRef.current = null;
    try {
      s?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    const v = videoRef.current;
    if (v) (v as unknown as { srcObject: MediaStream | null }).srcObject = null;
  }

  async function startStream(nextFacing: "user" | "environment") {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("הדפדפן לא תומך במצלמה");
      return;
    }

    setStarting(true);
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        (v as unknown as { srcObject: MediaStream | null }).srcObject = stream;
        try {
          await v.play();
        } catch {
          // ignore (some mobile browsers require explicit user gesture)
        }
      }
    } catch {
      setError("לא הצלחתי לגשת למצלמה (אישור/הרשאות)");
      stopStream();
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    void startStream(facing);
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facing]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Camera"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-border/60 bg-card shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>
            <span aria-hidden="true" className="mr-2">
              ✖
            </span>
            <span>Close</span>
          </button>

          <button
            type="button"
            className="ui-btn ui-btn-secondary"
            disabled={starting}
            onClick={() => setFacing((p) => (p === "environment" ? "user" : "environment"))}
            aria-label="Switch camera"
            title="Switch camera"
          >
            <IconSwitchCamera className="mr-2 h-5 w-5" />
            <span>Switch</span>
          </button>
        </div>

        {error ? (
          <div className="border-b border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">{error}</div>
        ) : null}

        <div className="relative aspect-[3/4] w-full bg-black sm:aspect-video">
          <video
            ref={videoRef}
            className="h-full w-full object-contain"
            muted
            playsInline
            autoPlay
          />

          {starting ? (
            <div className="absolute inset-0 grid place-items-center text-sm text-white/80">Starting camera…</div>
          ) : null}
        </div>

        <div className="flex items-center justify-center gap-3 px-3 py-3">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={starting || Boolean(error)}
            onClick={async () => {
              const v = videoRef.current;
              if (!v) return;
              const w = v.videoWidth || 1280;
              const h = v.videoHeight || 720;
              if (!w || !h) {
                setError("המצלמה לא מוכנה עדיין");
                return;
              }
              const canvas = document.createElement("canvas");
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext("2d");
              if (!ctx) {
                setError("לא הצלחתי לצלם");
                return;
              }
              ctx.drawImage(v, 0, 0, w, h);
              try {
                const file = await canvasToJpegFile(canvas, `photo-${Date.now()}`);
                onPick(file);
              } catch {
                setError("לא הצלחתי לצלם");
              }
            }}
          >
            <IconCamera className="mr-2 h-5 w-5" />
            <span>Capture</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function seedFromString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pseudoRandom(seed: number) {
  // xorshift32
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 0xffffffff;
  };
}

function aggregateToBars(samples: number[], bars: number) {
  if (!samples.length || bars <= 0) return [];
  const out: number[] = [];
  const step = samples.length / bars;
  for (let i = 0; i < bars; i++) {
    const start = Math.floor(i * step);
    const end = Math.floor((i + 1) * step);
    let peak = 0;
    const to = Math.max(end, start + 1);
    for (let j = start; j < to && j < samples.length; j++) {
      peak = Math.max(peak, clamp(samples[j] ?? 0, 0, 1));
    }
    out.push(peak);
  }
  return out;
}

function Waveform({
  seed,
  progress,
  bars = 34,
  values,
  className,
}: {
  seed: string;
  progress: number;
  bars?: number;
  values?: number[];
  className?: string;
}) {
  const rand = pseudoRandom(seedFromString(seed));
  const normalized = values?.length ? aggregateToBars(values, bars) : null;
  const heights = normalized
    ? Array.from({ length: bars }, (_, i) => {
        const v = normalized[i] ?? 0;
        return 3 + Math.floor(clamp(v, 0, 1) * 24);
      })
    : Array.from({ length: bars }, () => 6 + Math.floor(rand() * 18));
  const activeBars = Math.floor(clamp(progress, 0, 1) * bars);
  return (
    <div className={className} aria-hidden="true">
      <div className="flex items-end gap-[2px]">
        {heights.map((h, i) => (
          <div
            key={`${seed}:${i}`}
            className={i <= activeBars ? "opacity-100" : "opacity-40"}
            style={{ height: `${h}px`, width: "2px", borderRadius: "2px", background: "currentColor" }}
          />
        ))}
      </div>
    </div>
  );
}

function AudioBubble({
  url,
  name,
  mine,
  seed,
  waveform,
  avatarUser,
  avatarSide,
}: {
  url: string;
  name: string | null;
  mine: boolean;
  seed: string;
  waveform?: number[];
  avatarUser?: { username: string; name: string | null; avatarUrl: string | null };
  avatarSide?: "start" | "end";
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrubRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);

  const progress = duration > 0 ? current / duration : 0;

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    // Reset UI state when the source changes.
    setIsPlaying(false);
    setCurrent(0);
    setDuration(0);

    const readDuration = () => {
      const d = el.duration;
      return Number.isFinite(d) && d > 0 ? d : 0;
    };

    const syncMeta = () => setDuration(readDuration());
    const syncTime = () => setCurrent(el.currentTime || 0);

    const onLoaded = () => syncMeta();
    const onDurationChange = () => syncMeta();
    const onTime = () => {
      // Some browsers/files (e.g. webm) can have duration=0 until later.
      if (!duration) syncMeta();
      syncTime();
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      setIsPlaying(false);
      syncTime();
    };

    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("loadeddata", onLoaded);
    el.addEventListener("canplay", onLoaded);
    el.addEventListener("durationchange", onDurationChange);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);

    // If metadata already loaded before the effect ran (cache), initialize immediately.
    if (el.readyState >= 1) {
      syncMeta();
      syncTime();
    }

    return () => {
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("loadeddata", onLoaded);
      el.removeEventListener("canplay", onLoaded);
      el.removeEventListener("durationchange", onDurationChange);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (!isPlaying) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      setCurrent(el.currentTime || 0);
      const d = el.duration;
      if (Number.isFinite(d) && d > 0) setDuration(d);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  };

  const seek = (pct: number) => {
    const el = audioRef.current;
    if (!el) return;
    const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    if (!d) return;
    el.currentTime = clamp(pct, 0, 1) * d;
    setCurrent(el.currentTime || 0);
  };

  const seekFromPointerEvent = (e: PointerEvent | React.PointerEvent) => {
    const el = scrubRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clientX = (e as unknown as { clientX: number }).clientX;
    const pct = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
    seek(pct);
  };

  return (
    <div className="mt-2">
      <audio ref={audioRef} src={url} preload="metadata" />

      <div className="text-foreground">
        <div className="flex items-center gap-3">
          {avatarUser && avatarSide === "start" ? (
            <Avatar
              user={avatarUser}
              size="sm"
              alt={avatarUser.name ?? avatarUser.username}
              className="h-8 w-8 shrink-0"
            />
          ) : null}

          <button
            type="button"
            className={
              mine
                ? "inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary-foreground text-primary"
                : "inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/60 bg-background text-foreground"
            }
            onClick={toggle}
            aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
            title={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <IconPause className="h-5 w-5" /> : <IconPlay className="h-5 w-5" />}
          </button>

          <div
            ref={scrubRef}
            className="relative min-w-0 flex-1 select-none touch-none"
            onPointerDown={(e) => {
              // Drag-to-seek like WhatsApp
              draggingRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              seekFromPointerEvent(e);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              seekFromPointerEvent(e);
            }}
            onPointerUp={(e) => {
              draggingRef.current = false;
              try {
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }}
            role="slider"
            aria-label="Voice message position"
            aria-valuemin={0}
            aria-valuemax={duration || 0}
            aria-valuenow={current}
            tabIndex={0}
            title={name ?? "Voice message"}
          >
            <Waveform
              seed={seed}
              progress={progress}
              bars={48}
              values={waveform}
              className={mine ? "text-foreground" : "text-foreground/70"}
            />

            {/* Playhead indicator */}
            <div
              className="pointer-events-none absolute inset-y-0"
              style={{ left: `${clamp(progress, 0, 1) * 100}%` }}
            >
              <div
                className={mine ? "h-full w-px bg-foreground/40" : "h-full w-px bg-foreground/30"}
              />
              <div
                className={
                  mine
                    ? "absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-foreground/70"
                    : "absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-foreground/60"
                }
              />
            </div>
          </div>

          <div className={mine ? "text-[11px] text-primary-foreground/80" : "text-[11px] text-muted-foreground"}>
            {formatDuration(duration ? Math.max(0, Math.round(duration - current)) : 0)}
          </div>

          {avatarUser && avatarSide === "end" ? (
            <Avatar
              user={avatarUser}
              size="sm"
              alt={avatarUser.name ?? avatarUser.username}
              className="h-8 w-8 shrink-0"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

type OtherUser = {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type UserBadge = {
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
  waveform?: number[];
  createdAt: string;
  readAt: string | null;
};

type Props = {
  meId: string;
  meUser: UserBadge;
  other: OtherUser;
  messages: Message[];
  lastReadMessageId: string | null;
};

export function MessageThreadClient({ meId, meUser, other, messages, lastReadMessageId }: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartMsRef = useRef<number | null>(null);
  const recordTickRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const analyserDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const recordMeterRef = useRef<number | null>(null);
  const recordSamplesRef = useRef<number[]>([]);
  const didInitialScrollRef = useRef(false);
  const latestServerCreatedAtRef = useRef<string | null>(null);
  const [locallyRead, setLocallyRead] = useState(() => new Set<string>());
  const [content, setContent] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [localMessages, setLocalMessages] = useState<Message[]>(() => messages);
  const [newBelowCount, setNewBelowCount] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordWaveform, setRecordWaveform] = useState<number[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [imageViewer, setImageViewer] = useState<{ url: string; name: string | null; mime: string | null } | null>(
    null,
  );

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
    return () => {
      // Cleanup recording resources on unmount.
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        // ignore
      }
      if (recordTickRef.current) {
        window.clearInterval(recordTickRef.current);
        recordTickRef.current = null;
      }
      if (recordMeterRef.current) {
        window.clearInterval(recordMeterRef.current);
        recordMeterRef.current = null;
      }
      try {
        audioCtxRef.current?.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
      analyserRef.current = null;
      analyserDataRef.current = null;
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    };
  }, []);

  async function sendMessage(params: { text: string; file: File | null; waveform?: number[] }) {
    const trimmed = params.text.trim();
    const fileToSend = params.file;
    if (sending) return;
    if (!trimmed && !fileToSend) return;

    const tempId = `temp:${Date.now()}:${Math.random().toString(16).slice(2)}`;
    const optimistic: Message = {
      id: tempId,
      senderId: meId,
      recipientId: other.id,
      content: trimmed,
      attachmentUrl: null,
      attachmentName: fileToSend?.name ?? null,
      attachmentMime: fileToSend?.type ?? null,
      waveform: params.waveform,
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
        prev.map((m) => {
          if (m.id !== tempId) return m;
          const next = data.message!;
          return {
            ...next,
            waveform: m.waveform,
          };
        }),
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

  function pickSupportedAudioMime() {
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/ogg;codecs=opus",
      "audio/webm",
      "audio/ogg",
    ];
    for (const c of candidates) {
      if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(c)) return c;
    }
    return "";
  }

  async function startRecording() {
    setRecordError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setRecordError("הדפדפן לא תומך בהקלטת קול");
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      setRecordError("הדפדפן לא תומך בהקלטת קול");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];
      recordSamplesRef.current = [];
      setRecordWaveform([]);
      recordStartMsRef.current = Date.now();
      setRecordSeconds(0);

      // Setup analyser for real-time waveform based on mic levels.
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.2;
      source.connect(analyser);
      analyserRef.current = analyser;
      analyserDataRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));

      if (recordMeterRef.current) window.clearInterval(recordMeterRef.current);
      recordMeterRef.current = window.setInterval(() => {
        const a = analyserRef.current;
        const data = analyserDataRef.current;
        if (!a || !data) return;
        a.getByteTimeDomainData(data);
        // RMS (0..1) as a proxy for loudness/decibels.
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        // Boost a bit to resemble WhatsApp visual density.
        const level = clamp(rms * 2.2, 0, 1);
        const arr = recordSamplesRef.current;
        arr.push(level);

        // Throttle React updates.
        if (arr.length % 3 === 0) {
          // Keep the last N samples so it doesn't grow unbounded.
          const max = 180; // ~9s at 50ms*3
          const sliced = arr.length > max ? arr.slice(arr.length - max) : arr.slice();
          recordSamplesRef.current = sliced;
          setRecordWaveform(sliced);
        }
      }, 50);

      const mimeType = pickSupportedAudioMime();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;

      recorder.addEventListener("dataavailable", (e) => {
        if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
      });

      recorder.addEventListener("stop", () => {
        recordStreamRef.current?.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
      });

      // Use a small timeslice so we get periodic dataavailable events,
      // and still emit the final chunk on stop.
      recorder.start(250);
      setIsRecording(true);

      if (recordTickRef.current) window.clearInterval(recordTickRef.current);
      recordTickRef.current = window.setInterval(() => {
        const start = recordStartMsRef.current;
        if (!start) return;
        setRecordSeconds(Math.floor((Date.now() - start) / 1000));
      }, 250);
    } catch {
      setRecordError("לא הצלחתי לגשת למיקרופון (אישור/הרשאות)");
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      mediaRecorderRef.current = null;
      setIsRecording(false);
    }
  }

  async function stopRecordingAndMaybeSend(shouldSend: boolean) {
    const recorder = mediaRecorderRef.current;
    if (!recorder) {
      setIsRecording(false);
      return;
    }

    setIsRecording(false);
    mediaRecorderRef.current = null;
    recordStartMsRef.current = null;
    if (recordTickRef.current) {
      window.clearInterval(recordTickRef.current);
      recordTickRef.current = null;
    }

    if (recordMeterRef.current) {
      window.clearInterval(recordMeterRef.current);
      recordMeterRef.current = null;
    }

    try {
      audioCtxRef.current?.close();
    } catch {
      // ignore
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
    analyserDataRef.current = null;

    const stopped = new Promise<void>((resolve) => {
      recorder.addEventListener(
        "stop",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    try {
      if (recorder.state !== "inactive") {
        try {
          recorder.requestData();
        } catch {
          // ignore
        }
        recorder.stop();
      }
    } catch {
      // ignore
    }

    // Wait for the final dataavailable chunk to be delivered.
    try {
      await stopped;
    } catch {
      // ignore
    }

    if (!shouldSend) {
      recordChunksRef.current = [];
      recordSamplesRef.current = [];
      setRecordWaveform([]);
      return;
    }

    const chunks = [...recordChunksRef.current];
    recordChunksRef.current = [];
    if (chunks.length === 0) {
      setRecordError("ההקלטה ריקה");
      return;
    }

    const type = chunks[0]?.type || "audio/webm";
    const blob = new Blob(chunks, { type });
    const ext = type.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `voice-${Date.now()}.${ext}`, { type });
    const wf = recordSamplesRef.current.length ? recordSamplesRef.current.slice() : recordWaveform;
    recordSamplesRef.current = [];
    setRecordWaveform([]);
    await sendMessage({ text: "", file, waveform: wf });
  }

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
    await sendMessage({ text: content, file: attachment });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onPick={(file) => {
          setAttachment(file);
          setCameraOpen(false);
        }}
      />

      <ImageLightboxModal
        open={Boolean(imageViewer)}
        image={imageViewer}
        onClose={() => setImageViewer(null)}
      />

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="min-h-0 h-full space-y-2 overflow-auto overscroll-contain rounded-lg border border-border/60 bg-card p-3 lg:px-15"
        >
          {localMessages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No messages yet. Say hi.</p>
          ) : (
            localMessages.map((m, idx) => {
              const mine = m.senderId === meId;
              const effectiveReadAt = m.readAt ?? (locallyRead.has(m.id) ? new Date().toISOString() : null);
              const attachmentUrl = m.attachmentUrl ?? null;
              const attachmentSrc = toPublicMediaUrl(attachmentUrl) ?? attachmentUrl;
              const attachmentName = m.attachmentName ?? null;
              const attachmentMime = m.attachmentMime ?? null;
              const showDayChip = idx === 0 || ymdKey(localMessages[idx - 1]?.createdAt ?? "") !== ymdKey(m.createdAt);

              const mineTickStatus: "pending" | "sent" | "read" = m.id.startsWith("temp:")
                ? "pending"
                : effectiveReadAt
                  ? "read"
                  : "sent";

              return (
                <div key={m.id} data-message-id={m.id}>
                  {showDayChip ? (
                    <div className="my-2 flex justify-center">
                      <div className="rounded-full border border-border/60 bg-background px-3 py-1 text-xs text-muted-foreground">
                        {formatDayChip(m.createdAt)}
                      </div>
                    </div>
                  ) : null}

                  <div className={mine ? "flex justify-end" : "flex justify-start"}>
                    <div
                      className={
                        mine
                          ? "max-w-[92%] rounded-2xl border border-primary/20 bg-primary/10 px-4 py-2.5 text-sm text-foreground"
                          : "max-w-[92%] rounded-2xl border border-border/60 bg-background px-4 py-2.5 text-sm text-foreground"
                      }
                    >
                      {m.content ? <div className="whitespace-pre-wrap">{m.content}</div> : null}

                      {attachmentSrc ? (
                        attachmentMime?.startsWith("image/") ? (
                          <button
                            type="button"
                            className="mt-2 w-[min(320px,64vw)] overflow-hidden rounded-md border border-border/60 bg-background text-left"
                            onClick={() =>
                              setImageViewer({
                                url: attachmentSrc,
                                name: attachmentName ?? null,
                                mime: attachmentMime ?? null,
                              })
                            }
                            aria-label={attachmentName ? `Open image ${attachmentName}` : "Open image"}
                            title="Open"
                          >
                            <div className="aspect-[4/5] w-full">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={attachmentSrc}
                                alt={attachmentName ?? "Attachment"}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          </button>
                        ) : attachmentMime?.startsWith("video/") ? (
                          <video
                            src={attachmentSrc}
                            controls
                            className="mt-2 max-h-64 w-full rounded-md border border-border/60"
                          />
                        ) : attachmentMime?.startsWith("audio/") ? (
                          <AudioBubble
                            url={attachmentSrc}
                            name={attachmentName}
                            mine={mine}
                            seed={m.id}
                            waveform={m.waveform}
                            avatarUser={mine ? meUser : other}
                            avatarSide={mine ? "start" : "end"}
                          />
                        ) : (
                          <a
                            className="ui-link mt-2 block break-all"
                            href={attachmentSrc}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {attachmentName ?? "Download attachment"}
                          </a>
                        )
                      ) : null}

                      <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                        <span>{formatTimeHM(m.createdAt)}</span>
                        {mine ? <MessageTicks status={mineTickStatus} /> : null}
                      </div>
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

      <div className="sticky bottom-0 z-10 mt-3 bg-background pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <form className="space-y-2" onSubmit={handleSubmit}>
          {recordError ? (
            <div className="rounded-lg border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground">
              {recordError}
            </div>
          ) : null}

          {attachment ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-3 py-2 text-sm">
              <div className="min-w-0 truncate text-muted-foreground">{attachment.name}</div>
              <button type="button" className="ui-link shrink-0" onClick={() => setAttachment(null)}>
                Remove
              </button>
            </div>
          ) : null}

          <div className="flex items-end gap-2 rounded-full border border-border/60 bg-card px-2 py-2">
            {isRecording ? (
              <button
                type="button"
                className="ui-btn ui-btn-ghost h-9 w-9 shrink-0 rounded-full p-0 text-muted-foreground"
                aria-label="Cancel recording"
                title="Cancel"
                onClick={() => void stopRecordingAndMaybeSend(false)}
              >
                <IconTrash className="h-5 w-5" />
              </button>
            ) : (
              <div className="flex items-center gap-1">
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
                    disabled={sending || isRecording}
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
                  aria-label="Camera"
                  title="Camera"
                  disabled={sending || isRecording || Boolean(attachment)}
                  onClick={() => setCameraOpen(true)}
                >
                  <IconCamera className="h-5 w-5" />
                </button>
              </div>
            )}

            {isRecording ? (
              <div className="flex min-w-0 flex-1 items-center gap-3 px-2">
                <div className="text-sm text-muted-foreground">{formatDuration(recordSeconds)}</div>
                <div className="min-w-0 flex-1 text-muted-foreground">
                  <Waveform
                    seed={`rec:${other.id}:${meId}`}
                    progress={1}
                    bars={56}
                    values={recordWaveform.length ? recordWaveform : undefined}
                  />
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="ui-btn ui-btn-ghost h-9 w-9 shrink-0 rounded-full p-0 text-muted-foreground"
                  aria-label="Insert emoji"
                  title="Emoji"
                  disabled={sending || isRecording}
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
                  disabled={sending || isRecording}
                  onChange={(e) => setContent(e.target.value)}
                />
              </>
            )}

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
            ) : isRecording ? (
              <button
                type="button"
                className="ui-btn ui-btn-primary h-9 w-9 shrink-0 rounded-full p-0"
                aria-label="Send recording"
                title="Send"
                disabled={sending}
                onClick={() => void stopRecordingAndMaybeSend(true)}
              >
                <span className="sr-only">Send</span>
                <IconSend className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                className={
                  isRecording
                    ? "ui-btn ui-btn-primary h-9 w-9 shrink-0 rounded-full p-0"
                    : "ui-btn ui-btn-secondary h-9 w-9 shrink-0 rounded-full p-0"
                }
                aria-label="Voice message"
                title="Voice message"
                disabled={sending || Boolean(attachment)}
                onClick={() => {
                  if (sending || attachment) return;
                  if (isRecording) {
                    void stopRecordingAndMaybeSend(true);
                  } else {
                    void startRecording();
                  }
                }}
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
