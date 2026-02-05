"use client";

import * as React from "react";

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
    try {
      const v = window.localStorage.getItem(storageKey);
      if (v === "0") setOpen(false);
      if (v === "1") setOpen(true);
    } catch {
      // ignore
    }
  }, [storageKey]);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(storageKey, open ? "1" : "0");
    } catch {
      // ignore
    }
  }, [hydrated, open, storageKey]);

  React.useEffect(() => {
    // Expose the current sidebar offset to the repo layout header/container.
    // We set a CSS variable on the document root so server components can
    // reference it via CSS without needing to know client state.
    if (typeof document === "undefined") return;

    const el = document.documentElement;
    const px = open ? `${sidebarWidthPx + gapPx}px` : "0px";
    el.style.setProperty("--repo-files-pane-left-pad", px);

    return () => {
      // Reset on unmount to avoid leaking padding onto other pages.
      el.style.setProperty("--repo-files-pane-left-pad", "0px");
    };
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
