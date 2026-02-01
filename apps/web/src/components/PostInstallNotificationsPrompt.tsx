"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

const DISMISS_KEY = "pwa_notifications_prompt_dismissed_forever";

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

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

type Props = {
  enabled: boolean;
};

export function PostInstallNotificationsPrompt({ enabled }: Props) {
  const pathname = usePathname();
  const [vapidPublicKey, setVapidPublicKey] = useState("");

  const [dismissed, setDismissed] = useState(true);
  const [standalone, setStandalone] = useState(false);
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eligiblePath = useMemo(() => {
    if (!pathname) return true;
    if (pathname.startsWith("/auth")) return false;
    if (pathname.startsWith("/api/")) return false;
    return true;
  }, [pathname]);

  const canConfigure = useMemo(() => Boolean(vapidPublicKey), [vapidPublicKey]);

  useEffect(() => {
    setStandalone(isStandalone());

    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      setDismissed(false);
    }

    const ok =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;

    setSupported(ok);
    if (ok) setPermission(Notification.permission);

    void (async () => {
      if (!ok) return;
      try {
        // Fetch VAPID public key at runtime so we don't depend on build-time env.
        const res = await fetch("/api/push/public-key", { method: "GET" });
        if (res.ok) {
          const data = (await res.json()) as { publicKey?: unknown };
          const pk = String(data.publicKey ?? "").trim();
          if (pk) setVapidPublicKey(pk);
        }

        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        setSubscribed(Boolean(sub));
      } catch {
        setSubscribed(false);
      }
    })();

    function onAppInstalled() {
      setStandalone(true);
      // We want to ask for notifications right after install (via our own UI),
      // but still require a user click to trigger Notification.requestPermission.
      try {
        localStorage.removeItem(DISMISS_KEY);
      } catch {
        // ignore
      }
      setDismissed(false);
    }

    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  async function enableNotifications() {
    setBusy(true);
    setError(null);

    try {
      if (!supported) throw new Error("Push not supported on this device/browser");
      if (!canConfigure) throw new Error("Push not configured (missing NEXT_PUBLIC_VAPID_PUBLIC_KEY)");

      const p = await Notification.requestPermission();
      setPermission(p);
      if (p !== "granted") throw new Error("Notification permission not granted");

      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });

      const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
      });

      if (!res.ok) {
        if (res.status === 401) throw new Error("Please sign in to enable notifications");
        throw new Error("Failed to save subscription");
      }

      setSubscribed(true);
      setDismissed(true);
      try {
        localStorage.setItem(DISMISS_KEY, "1");
      } catch {
        // ignore
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to enable notifications");
    } finally {
      setBusy(false);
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

  // We can’t support Web Push on *every* browser/platform.
  // Show a consistent banner everywhere and:
  // - Enable the button only when the current browser supports PushManager + SW and VAPID is configured.
  // - Otherwise show a clear reason and (when relevant) how to enable (e.g. install PWA on iOS).
  const shouldShow = enabled && eligiblePath && !dismissed && permission !== "denied" && !subscribed;

  const ios = useMemo(() => isIosDevice(), []);

  const canEnableNow = supported && canConfigure;
  const reason = useMemo(() => {
    if (permission === "denied") return "Notifications are blocked in your browser settings.";
    if (!supported) {
      if (ios && !standalone) return "On iPhone/iPad, notifications work only after installing the app to Home Screen (iOS 16.4+).";
      return "This browser doesn’t support Web Push notifications.";
    }
    if (!canConfigure) return "Notifications are not configured yet on the server.";
    return null;
  }, [permission, supported, ios, standalone, canConfigure]);

  if (!shouldShow) return null;

  return (
    <div className="fixed inset-x-0 bottom-4 z-50 px-3">
      <div className="mx-auto flex max-w-2xl items-start justify-between gap-3 rounded-xl border border-border/60 bg-card/95 p-4 shadow-lg backdrop-blur">
        <div className="min-w-0">
          <div className="text-sm font-semibold">Enable notifications</div>
          <div className="mt-0.5 text-sm text-muted-foreground">
            Approve notifications to get alerts for new messages and in-app notifications.
          </div>
          {reason ? <div className="mt-2 text-xs text-muted-foreground">{reason}</div> : null}
          <div className="mt-2 text-[11px] text-muted-foreground">
            Status: permission={permission} · subscribed={subscribed ? "yes" : "no"} · pushSupported={supported ? "yes" : "no"}
          </div>
          {error ? <div className="mt-2 text-xs text-red-600">{error}</div> : null}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={() => void enableNotifications()}
            disabled={busy || !canEnableNow}
          >
            {busy ? "Enabling…" : "Allow"}
          </button>

          <button type="button" className="ui-link text-xs" onClick={dismissForever}>
            Don’t show again
          </button>
        </div>
      </div>
    </div>
  );
}
