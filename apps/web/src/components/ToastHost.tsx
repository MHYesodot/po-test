"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

type ToastPayload = {
  message: string;
  kind?: "success" | "error" | "info";
};

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(";");
  for (const raw of parts) {
    const part = raw.trim();
    if (part.startsWith(prefix)) return decodeURIComponent(part.slice(prefix.length));
  }
  return null;
}

function clearCookie(name: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${encodeURIComponent(name)}=; Max-Age=0; path=/; samesite=lax`;
}

export function ToastHost() {
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const routeKey = `${pathname}?${searchParams.toString()}`;

  useEffect(() => {
    const raw = readCookie("pn_toast");
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw) as ToastPayload;
      if (parsed?.message) setToast(parsed);
    } catch {
      // ignore
    } finally {
      clearCookie("pn_toast");
    }
  }, [routeKey]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  if (!toast) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <div className="pointer-events-auto w-full max-w-md">
        <div className="ui-card flex items-start gap-3 border-l-4 border-l-primary bg-card/95 p-3 shadow-sm backdrop-blur">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium leading-5">{toast.message}</div>
          </div>
          <button
            type="button"
            className="ui-action shrink-0 text-sm"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
