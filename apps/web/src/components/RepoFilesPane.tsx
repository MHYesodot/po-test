"use client";

import * as React from "react";

const REPO_FILES_PANE_SHELL_ID = "repo-files-pane-shell";

function getCookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie.split(";");
  for (const p of parts) {
    const [k, ...rest] = p.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function IconChevronLeft({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" />
    </svg>
  );
}

function IconChevronRight({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function RepoFilesPane({
  sidebar,
  children,
  storageKey = "repo-files-sidebar-open",
  defaultOpen = true,
  sidebarWidthPx = 288,
  gapPx = 16,
}: {
  sidebar: React.ReactNode;
  children: React.ReactNode;
  storageKey?: string;
  defaultOpen?: boolean;
  sidebarWidthPx?: number;
  gapPx?: number;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    setHydrated(true);

    // Prefer cookie (SSR-visible) for initial open state.
    const cookie = getCookieValue(storageKey);
    if (cookie === "0") {
      setOpen(false);
      return;
    }
    if (cookie === "1") {
      setOpen(true);
      return;
    }
  }, [storageKey]);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(storageKey, open ? "1" : "0");
    } catch {
      // ignore
    }

    // Keep an SSR-visible cookie in sync so the initial server render can
    // allocate padding immediately (no first-paint overlap).
    try {
      const year = 60 * 60 * 24 * 365;
      document.cookie = `${encodeURIComponent(storageKey)}=${open ? "1" : "0"}; Path=/; Max-Age=${year}; SameSite=Lax`;
    } catch {
      // ignore
    }
  }, [hydrated, open, storageKey]);

  React.useEffect(() => {
    // Update padding on the repo layout shell so header + content shift together.
    if (typeof document === "undefined") return;

    const el = document.getElementById(REPO_FILES_PANE_SHELL_ID);
    if (!el) return;
    const px = open ? `${sidebarWidthPx + gapPx}px` : "0px";
    el.style.setProperty("--repo-files-pane-left-pad", px);
  }, [gapPx, open, sidebarWidthPx]);

  return (
    <div className="relative min-w-0">
      <div className="min-w-0">{children}</div>

      {/* Desktop-only: fixed sidebar + collapse control */}
      <div className="hidden lg:block">
        <div className="fixed left-64 top-28 z-40">
          {open ? (
            <div className="relative">
              <div className="w-72 max-h-[calc(100vh-9rem)] overflow-auto">{sidebar}</div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="absolute -right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-border/70 bg-background shadow-sm hover:bg-muted"
                aria-label="Collapse files sidebar"
                title="Collapse"
              >
                <IconChevronLeft className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-background shadow-sm hover:bg-muted"
              aria-label="Expand files sidebar"
              title="Expand"
            >
              <IconChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
