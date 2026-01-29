"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { connectRealtime } from "@/lib/realtimeClient";

export function RealtimeRefreshOnEvents({ events }: { events: string[] }) {
  const router = useRouter();

  useEffect(() => {
    const conn = connectRealtime({
      onEvent: (event) => {
        if (!event || typeof event !== "object") return;
        const type = (event as { type?: unknown }).type;
        if (typeof type !== "string") return;
        if (!events.includes(type)) return;
        router.refresh();
      },
    });

    return () => conn.close();
  }, [events, router]);

  return null;
}
