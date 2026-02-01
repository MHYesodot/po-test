"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const DISMISS_KEY = "pwa_install_prompt_dismissed_forever";

function isStandalone() {
  if (typeof window === "undefined") return false;
  // iOS Safari
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (typeof (navigator as any).standalone === "boolean") return Boolean((navigator as any).standalone);
  return window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
}

function isIosDevice() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isIpad() {
  if (typeof navigator === "undefined") return false;
  return /ipad/i.test(navigator.userAgent);
}

function isAndroidDevice() {
  if (typeof navigator === "undefined") return false;
  return /android/i.test(navigator.userAgent);
}

export function InstallPwaPrompt() {
  const pathname = usePathname();

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [iosHint, setIosHint] = useState<string | null>(null);
  const [iosCoachmarkOpen, setIosCoachmarkOpen] = useState(false);

  const eligiblePath = useMemo(() => {
    if (!pathname) return true;
    if (pathname.startsWith("/auth")) return false;
    if (pathname.startsWith("/api/")) return false;
    return true;
  }, [pathname]);

  const ios = useMemo(() => isIosDevice(), []);
  const ipad = useMemo(() => isIpad(), []);
  const android = useMemo(() => isAndroidDevice(), []);

  useEffect(() => {
    setInstalled(isStandalone());
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      setDismissed(false);
    }

    function onBeforeInstallPrompt(e: Event) {
      // Chrome/Edge: capture and show our own UI.
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }

    function onAppInstalled() {
      setInstalled(true);
      setDeferredPrompt(null);
      try {
        localStorage.setItem(DISMISS_KEY, "1");
      } catch {
        // ignore
      }
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  // Android/desktop: show only when we have the real install prompt.
  // iOS: show even without prompt (A2HS is manual) and guide the user.
  const shouldShow = eligiblePath && !installed && !dismissed && (ios || Boolean(deferredPrompt));

  async function install() {
    setIosHint(null);

    if (ios) {
      // iOS Safari does not allow programmatic installation.
      // IMPORTANT: the Web Share API share sheet does NOT include "Add to Home Screen",
      // so we must guide the user to use Safari's own Share button.
      setIosCoachmarkOpen(true);
      setIosHint('Tap Safari Share (square with arrow) → "Add to Home Screen".');
      return;
    }

    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        // appinstalled event usually follows; keep optimistic
        setDeferredPrompt(null);
      }
    } finally {
      setInstalling(false);
    }
  }

  function dismissForever() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  }

  if (!shouldShow) return null;

  return (
    <>
    <div className="fixed inset-x-0 bottom-4 z-50 px-3">
      <div className="mx-auto flex max-w-2xl items-start justify-between gap-3 rounded-xl border border-border/60 bg-card/95 p-4 shadow-lg backdrop-blur">
        <div className="min-w-0">
          <div className="text-sm font-semibold">Install Codeza</div>
          <div className="mt-0.5 text-sm text-muted-foreground">
            Get the app on your device for faster access and better notifications.
          </div>

          {iosHint ? (
            <div className="mt-2 text-xs text-muted-foreground">{iosHint}</div>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={() => void install()}
            disabled={installing}
          >
            {installing
              ? "Installing…"
              : ios
                ? "Add to Home Screen"
                : android
                  ? "Install app"
                  : "Install"}
          </button>

          <button type="button" className="ui-link text-xs" onClick={dismissForever}>
            Don’t show again
          </button>
        </div>
      </div>
    </div>
    {iosCoachmarkOpen ? (
      <div
        className="fixed inset-0 z-[60] bg-black/60"
        role="dialog"
        aria-modal="true"
        onClick={() => setIosCoachmarkOpen(false)}
      >
        <div
          className={
            ipad
              ? "absolute right-6 top-6 max-w-[22rem] rounded-xl border border-border/60 bg-card p-4 shadow-xl"
              : "absolute bottom-24 left-1/2 w-[min(22rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl border border-border/60 bg-card p-4 shadow-xl"
          }
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-sm font-semibold">Install on iPhone</div>
          <div className="mt-1 text-sm text-muted-foreground">
            iOS doesn’t allow one-tap install from a website. Use Safari’s Share button, then select “Add to Home Screen”.
          </div>

          <div className="mt-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">1</span>
              <span>Tap Safari <span className="font-semibold">Share</span> (square with arrow)</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">2</span>
              <span>Tap <span className="font-semibold">Add to Home Screen</span></span>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setIosCoachmarkOpen(false)}>
              Got it
            </button>
          </div>
        </div>

        {/* Pointer */}
        {ipad ? (
          <div className="pointer-events-none absolute right-10 top-20 text-white/90">
            <div className="text-xs">Share is up here</div>
            <div className="mt-2 h-10 w-10 rotate-45 border-t-2 border-r-2 border-white/90" />
          </div>
        ) : (
          <div className="pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 text-white/90">
            <div className="text-xs text-center">Share button is in Safari toolbar</div>
            <div className="mx-auto mt-2 h-10 w-10 rotate-45 border-t-2 border-l-2 border-white/90" />
          </div>
        )}
      </div>
    ) : null}
    </>
  );
}
