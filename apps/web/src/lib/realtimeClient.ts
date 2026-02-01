export type RealtimeEnvelope =
  | { type: "ready" }
  | { type: "event"; event: unknown };

export type RealtimeConnectOptions = {
  onEvent: (event: unknown) => void;
  onReady?: () => void;
};

function isLocalhostHost(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function isLocalhostUrl(url: string) {
  try {
    const parsed = new URL(url);
    return isLocalhostHost(parsed.hostname);
  } catch {
    return false;
  }
}

function getWsUrl() {
  const envUrl = process.env.NEXT_PUBLIC_REALTIME_WS_URL;

  // When accessed through a tunnel/reverse-proxy, a baked-in env like
  // ws://localhost:8787/ws will break external clients. Prefer deriving from
  // the current origin unless we're on localhost.
  if (typeof window !== "undefined") {
    const { protocol, hostname, host } = window.location;

    if (!isLocalhostHost(hostname)) {
      if (envUrl && !isLocalhostUrl(envUrl)) return envUrl;
      const wsProto = protocol === "https:" ? "wss:" : "ws:";
      return `${wsProto}//${host}/ws`;
    }
  }

  return envUrl ?? "ws://localhost:8787/ws";
}

export function connectRealtime({ onEvent, onReady }: RealtimeConnectOptions) {
  let ws: WebSocket | null = null;
  let stopped = false;
  let reconnectAttempt = 0;
  let lastTokenStatus: number | null = null;

  const connect = async () => {
    if (stopped) return;

    try {
      const tokenRes = await fetch("/api/realtime/token", {
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      lastTokenStatus = tokenRes.status;
      if (tokenRes.status === 401) {
        // Not signed in (or session expired). Don't keep retrying.
        stopped = true;
        return;
      }
      if (!tokenRes.ok) throw new Error("token");
      const { token } = (await tokenRes.json()) as { token: string };

      ws = new WebSocket(getWsUrl());

      ws.addEventListener("open", () => {
        reconnectAttempt = 0;
        ws?.send(JSON.stringify({ type: "auth", token }));
      });

      ws.addEventListener("message", (ev) => {
        let msg: RealtimeEnvelope;
        try {
          msg = JSON.parse(String(ev.data)) as RealtimeEnvelope;
        } catch {
          return;
        }

        if (msg.type === "ready") {
          onReady?.();
          return;
        }

        if (msg.type === "event") {
          onEvent(msg.event);
        }
      });

      ws.addEventListener("close", () => {
        ws = null;
        if (stopped) return;

        reconnectAttempt += 1;
        const delayMs = Math.min(10_000, 500 * 2 ** Math.min(reconnectAttempt, 5));
        window.setTimeout(connect, delayMs);
      });

      ws.addEventListener("error", () => {
        // close will trigger reconnect
        try {
          ws?.close();
        } catch {
          // ignore
        }
      });
    } catch {
      if (stopped) return;
      reconnectAttempt += 1;
      const baseDelay = lastTokenStatus === 500 ? 30_000 : 500;
      const delayMs = Math.min(60_000, baseDelay * 2 ** Math.min(reconnectAttempt, 5));
      window.setTimeout(connect, delayMs);
    }
  };

  void connect();

  return {
    close() {
      stopped = true;
      try {
        ws?.close();
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}
