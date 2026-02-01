"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    void (async () => {
      try {
        // Register the same SW used for push notifications.
        await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      } catch {
        // Best-effort: PWA installability should not break the app.
      }
    })();
  }, []);

  return null;
}
