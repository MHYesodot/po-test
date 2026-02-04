"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Avatar } from "@/components/Avatar";
import { hardRedirect } from "@/lib/hardRedirect";
import { connectRealtime } from "@/lib/realtimeClient";

type Me = {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type NavItem = {
  key: string;
  href?: string;
  label: string;
  icon: (props: { className?: string }) => ReactNode;
  onClick?: () => void;
};

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function IconHome({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1v-10.5Z" />
    </svg>
  );
}

function IconUsers({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function IconFolder({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 6a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z" />
    </svg>
  );
}

function IconBell({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 17H9m6 0h3l-1.5-1.5A2 2 0 0 1 16 14.09V11a4 4 0 0 0-8 0v3.09c0 .53-.21 1.04-.59 1.41L6 17h3"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 17a2 2 0 0 0 4 0" />
    </svg>
  );
}

function IconMessage({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v8Z"
      />
    </svg>
  );
}

function IconPlus({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}

const UNREAD_BADGE_CAP = 99;

function formatUnreadCount(count: number) {
  const safe = Number(count ?? 0);
  if (!Number.isFinite(safe) || safe <= 0) return "";
  if (safe > UNREAD_BADGE_CAP) return `${UNREAD_BADGE_CAP}+`;
  return String(Math.floor(safe));
}

function UnreadBadge({ count }: { count: number }) {
  const text = formatUnreadCount(count);
  if (!text) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -right-2 -top-2 inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-primary-foreground ring-2 ring-background"
    >
      {text}
    </span>
  );
}

export function AppNav({
  me,
  isAdmin = false,
  unreadNotifications = 0,
  unreadMessages = 0,
}: {
  me: Me | null;
  isAdmin?: boolean;
  unreadNotifications?: number;
  unreadMessages?: number;
}) {
  const pathname = usePathname();
  const isMessageThread = Boolean(
    pathname && pathname.startsWith("/messages/") && pathname !== "/messages",
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [unreadNotificationsState, setUnreadNotificationsState] = useState(unreadNotifications);
  const [unreadMessagesState, setUnreadMessagesState] = useState(unreadMessages);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setUnreadNotificationsState(unreadNotifications);
  }, [unreadNotifications]);

  useEffect(() => {
    setUnreadMessagesState(unreadMessages);
  }, [unreadMessages]);

  useEffect(() => {
    if (!me) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const handle = setTimeout(async () => {
      try {
        const res = await fetch("/api/unread-counts", {
          signal: controller.signal,
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { notifications: number; messages: number };
        setUnreadNotificationsState(Number(data.notifications ?? 0));
        setUnreadMessagesState(Number(data.messages ?? 0));
      } catch (e) {
        if ((e as { name?: string })?.name !== "AbortError") {
          // best-effort only
        }
      }
    }, 100);

    return () => {
      clearTimeout(handle);
      controller.abort();
    };
  }, [me, pathname]);

  useEffect(() => {
    if (!me) return;

    const fetchUnread = async () => {
      try {
        const res = await fetch("/api/unread-counts", {
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { notifications: number; messages: number };
        setUnreadNotificationsState(Number(data.notifications ?? 0));
        setUnreadMessagesState(Number(data.messages ?? 0));
      } catch {
        // best-effort only
      }
    };

    const conn = connectRealtime({
      onEvent: (event) => {
        if (!event || typeof event !== "object") return;
        const type = (event as { type?: unknown }).type;
        if (type === "unread:update" || type === "dm:new") {
          void fetchUnread();
        }
      },
    });

    return () => conn.close();
  }, [me]);

  const items: NavItem[] = useMemo(() => {
    if (!me) return [];
    return [
      { key: "home", href: "/", label: "Home", icon: IconHome },
      { key: "projects", href: "/projects", label: "Projects", icon: IconFolder },
      { key: "friends", href: "/friends", label: "Friends", icon: IconUsers },
      { key: "notifications", href: "/notifications", label: "Notifications", icon: IconBell },
      { key: "git-hosting", href: "/git-hosting", label: "Git Hosting", icon: IconFolder },
    ];
  }, [me]);

  const activeKey = useMemo(() => {
    if (!me) return null;
    if (pathname === "/") return "home";
    if (pathname.startsWith("/projects")) return "projects";
    if (pathname.startsWith("/friends")) return "friends";
    if (pathname.startsWith("/notifications")) return "notifications";
    if (pathname.startsWith("/git-hosting")) return "git-hosting";
    return null;
  }, [me, pathname]);

  return (
    <>
      <header
        className={cn(
          "sticky top-0 z-40 border-b border-border/60 bg-background",
          // On mobile, a message thread should be fullscreen (no global header).
          me && isMessageThread ? "hidden sm:block" : "",
        )}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          {!me ? (
            <Link href="/" className="font-semibold">
              Portfolio Network
            </Link>
          ) : (
            (() => {
              const label = unreadMessagesState > 0 ? `Messages (${formatUnreadCount(unreadMessagesState)} unread)` : "Messages";
              return (
            <Link
              href="/messages"
              className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted"
              aria-label={label}
              title={label}
            >
              <span className="relative inline-flex h-5 w-5 items-center justify-center">
                {IconMessage({ className: "h-5 w-5" })}
                <UnreadBadge count={unreadMessagesState} />
              </span>
              <span className="hidden sm:inline">Messages</span>
            </Link>
              );
            })()
          )}

          {!me ? (
            <Link
              href="/auth"
              className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Sign in
            </Link>
          ) : (
            <div className="flex items-center gap-3">
              <nav className="hidden items-center gap-2 sm:flex">
                {items.map((it) => {
                  const isActive = activeKey === it.key;
                  const base =
                    "inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors";
                  const cls = isActive
                    ? "border-border/60 bg-muted text-foreground"
                    : "border-border/60 bg-card text-muted-foreground hover:bg-muted";

                  const ariaLabel =
                    it.key === "notifications" && unreadNotificationsState > 0
                      ? `${it.label} (${formatUnreadCount(unreadNotificationsState)} unread)`
                      : it.label;

                  const iconEl = (
                    <span className="relative inline-flex h-4 w-4 items-center justify-center">
                      {it.icon({ className: "h-4 w-4" })}
                      {it.key === "notifications" ? <UnreadBadge count={unreadNotificationsState} /> : null}
                    </span>
                  );
                  if (it.href) {
                    return (
                      <Link
                        key={it.key}
                        href={it.href}
                        className={cn(base, cls)}
                        aria-label={ariaLabel}
                        title={ariaLabel}
                      >
                        {iconEl}
                        {it.label}
                      </Link>
                    );
                  }
                  return (
                    <button
                      key={it.key}
                      type="button"
                      onClick={it.onClick}
                      className={cn(base, cls)}
                      aria-label={ariaLabel}
                      title={ariaLabel}
                    >
                      {iconEl}
                      {it.label}
                    </button>
                  );
                })}
              </nav>

              <button
                type="button"
                className="rounded-full"
                onClick={() => setProfileOpen(true)}
                aria-label="Open profile"
              >
                <Avatar user={me} size="sm" alt="Profile" />
              </button>
            </div>
          )}
        </div>
      </header>

      {me && !isMessageThread ? (
        <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-border/60 bg-background sm:hidden">
          <div className="mx-auto grid max-w-5xl grid-cols-5 px-2 py-2">
            {items.slice(0, 2).map((it) => {
              const isActive = activeKey === it.key;
              const cls = cn(
                "flex flex-col items-center justify-center gap-1 rounded-md px-2 py-2 text-xs transition-colors",
                isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted",
              );

              const ariaLabel =
                it.key === "notifications" && unreadNotificationsState > 0
                  ? `${it.label} (${formatUnreadCount(unreadNotificationsState)} unread)`
                  : it.label;

              const iconEl = (
                <span className="relative inline-flex h-5 w-5 items-center justify-center">
                  {it.icon({ className: "h-5 w-5" })}
                  {it.key === "notifications" ? <UnreadBadge count={unreadNotificationsState} /> : null}
                </span>
              );
              if (it.href) {
                return (
                  <Link key={it.key} href={it.href} className={cls} aria-label={ariaLabel} title={ariaLabel}>
                    {iconEl}
                    <span>{it.label}</span>
                  </Link>
                );
              }
              return (
                <button key={it.key} type="button" onClick={it.onClick} className={cls} aria-label={ariaLabel} title={ariaLabel}>
                  {iconEl}
                  <span>{it.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              className={cn(
                "flex flex-col items-center justify-center gap-1 rounded-md px-2 py-2 text-xs transition-colors",
                "text-muted-foreground hover:bg-muted",
              )}
              aria-label="Create post"
              title="Create post"
              onClick={() => {
                window.dispatchEvent(new CustomEvent("pn:open-create-post"));
              }}
            >
              <span className="relative inline-flex h-5 w-5 items-center justify-center">
                {IconPlus({ className: "h-5 w-5" })}
              </span>
              <span>Post</span>
            </button>

            {items.slice(2).map((it) => {
              const isActive = activeKey === it.key;
              const cls = cn(
                "flex flex-col items-center justify-center gap-1 rounded-md px-2 py-2 text-xs transition-colors",
                isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted",
              );

              const ariaLabel =
                it.key === "notifications" && unreadNotificationsState > 0
                  ? `${it.label} (${formatUnreadCount(unreadNotificationsState)} unread)`
                  : it.label;

              const iconEl = (
                <span className="relative inline-flex h-5 w-5 items-center justify-center">
                  {it.icon({ className: "h-5 w-5" })}
                  {it.key === "notifications" ? <UnreadBadge count={unreadNotificationsState} /> : null}
                </span>
              );
              if (it.href) {
                return (
                  <Link key={it.key} href={it.href} className={cls} aria-label={ariaLabel} title={ariaLabel}>
                    {iconEl}
                    <span>{it.label}</span>
                  </Link>
                );
              }
              return (
                <button key={it.key} type="button" onClick={it.onClick} className={cls} aria-label={ariaLabel} title={ariaLabel}>
                  {iconEl}
                  <span>{it.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      ) : null}

      {me && profileOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Profile"
          onClick={() => setProfileOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-border/60 bg-card p-4 shadow-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Avatar user={me} alt="Profile" />
                <div>
                  <div className="font-semibold">{me.name ?? me.username}</div>
                  <div className="text-sm text-muted-foreground">@{me.username}</div>
                </div>
              </div>
              <button
                type="button"
                className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
                onClick={() => setProfileOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="mt-4 flex justify-between gap-2">
              <Link
                href={`/u/${me.username}`}
                className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
                onClick={() => setProfileOpen(false)}
              >
                View full profile
              </Link>
              <Link
                href="/settings/profile"
                className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
                onClick={() => setProfileOpen(false)}
              >
                Settings
              </Link>
            </div>

            <div className="mt-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Admin
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <Link
                  href="/admin/audit"
                  className={cn("ui-link", isAdmin ? "" : "text-muted-foreground")}
                  onClick={() => setProfileOpen(false)}
                >
                  Audit log
                </Link>
              </div>
              {!isAdmin ? (
                <div className="mt-1 text-xs text-muted-foreground">
                  Requires <span className="font-mono">CODEZA_ADMIN_EMAILS</span> allowlist.
                </div>
              ) : null}
            </div>

            <div className="mt-3">
              <button
                type="button"
                className="w-full rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
                onClick={() => {
                  setProfileOpen(false);
                  void (async () => {
                    await signOut({ callbackUrl: "/auth", redirect: false });
                    hardRedirect("/auth");
                  })();
                }}
              >
                Logout
              </button>
            </div>

            <div className="mt-5 border-t border-border/60 pt-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Git Hosting
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <Link href="/git-hosting" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Dashboard
                </Link>
                <Link href="/git-hosting/repos" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Repos
                </Link>
                <Link href="/settings/access-tokens" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Access tokens
                </Link>
                <Link href="/settings/security" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Security activity
                </Link>
              </div>
            </div>

            <div className="mt-5 border-t border-border/60 pt-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Info
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <Link href="/accessibility" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Accessibility
                </Link>
                <Link href="/privacy" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Privacy
                </Link>
                <Link href="/terms" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Terms
                </Link>
                <Link href="/about" className="ui-link" onClick={() => setProfileOpen(false)}>
                  About
                </Link>
                <Link href="/advertising" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Advertising
                </Link>
                <Link href="/business" className="ui-link" onClick={() => setProfileOpen(false)}>
                  Business
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
