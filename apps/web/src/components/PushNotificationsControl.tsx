"use client";

import { useEffect, useMemo, useState } from "react";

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

export function PushNotificationsControl() {
  const [vapidPublicKey, setVapidPublicKey] = useState("");

  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canConfigure = useMemo(() => {
    return Boolean(vapidPublicKey);
  }, [vapidPublicKey]);

  useEffect(() => {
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
        const res = await fetch("/api/push/public-key", { method: "GET" });
        if (res.ok) {
          const data = (await res.json()) as { publicKey?: unknown };
          const pk = String(data.publicKey ?? "").trim();
          if (pk) setVapidPublicKey(pk);
        }

        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg) {
          setSubscribed(false);
          return;
        }
        const sub = await reg.pushManager.getSubscription();
        setSubscribed(Boolean(sub));
      } catch {
        setSubscribed(false);
      }
    })();
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      if (!supported) throw new Error("Push not supported in this browser");
      if (!canConfigure) throw new Error("Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY");

      const p = await Notification.requestPermission();
      setPermission(p);
      if (p !== "granted") throw new Error("Notification permission not granted");

      const reg = await navigator.serviceWorker.register("/sw.js");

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

      if (!res.ok) throw new Error("Failed to save subscription");
      setSubscribed(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to enable push");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) {
        setSubscribed(false);
        return;
      }
      const endpoint = sub.endpoint;
      await sub.unsubscribe();

      await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });

      setSubscribed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to disable push");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      if (!res.ok) throw new Error("Failed to send test");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to send test");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-border/60 bg-card p-4">
      <h2 className="text-lg font-semibold">Device notifications</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Get a real notification when you receive a message or an in-app notification.
      </p>

      {!supported ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Not supported in this browser/device.
        </p>
      ) : !canConfigure ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Server not configured for push yet (missing NEXT_PUBLIC_VAPID_PUBLIC_KEY).
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!subscribed ? (
            <button className="ui-btn ui-btn-primary" onClick={() => void enable()} disabled={busy}>
              {busy ? "Enabling…" : "Enable"}
            </button>
          ) : (
            <>
              <button className="ui-btn ui-btn-secondary" onClick={() => void disable()} disabled={busy}>
                {busy ? "Disabling…" : "Disable"}
              </button>
              <button className="ui-btn ui-btn-secondary" onClick={() => void sendTest()} disabled={busy}>
                {busy ? "Sending…" : "Send test"}
              </button>
            </>
          )}

          <span className="text-xs text-muted-foreground">
            Permission: {permission} · Subscribed: {subscribed ? "yes" : "no"}
          </span>
        </div>
      )}

      {error ? <div className="mt-3 text-sm text-red-600">{error}</div> : null}
    </section>
  );
}
