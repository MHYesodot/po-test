import http from "node:http";
import crypto from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { getOrCreateCorrelationId } from "@po/kernel";

type LogLevel = "debug" | "info" | "warn" | "error";

function getEnv(): "dev" | "staging" | "prod" | "ci" {
  const envVar = (process.env.ENV ?? "").toLowerCase();
  if (envVar === "dev" || envVar === "staging" || envVar === "prod" || envVar === "ci") return envVar;
  if (process.env.CI) return "ci";
  if (process.env.NODE_ENV === "production") return "prod";
  if (process.env.NODE_ENV === "staging") return "staging";
  return "dev";
}

function generateCorrelationId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  const nodeUuid = (crypto as any).randomUUID?.();
  if (typeof nodeUuid === "string") return nodeUuid;
  return `cid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function log(level: LogLevel, msg: string, extra?: Record<string, unknown>) {
  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    service: "realtime",
    env: getEnv(),
    msg,
    ...extra,
  };

  // eslint-disable-next-line no-console
  console.log(JSON.stringify(entry));
}

function getOrCreateCorrelationIdForRequest(req: http.IncomingMessage): string {
  return getOrCreateCorrelationId(req.headers);
}

type AuthPayload = {
  userId: string;
  exp: number;
};

type PublishBody =
  | {
      kind: "user";
      userId: string;
      event: unknown;
    }
  | {
      kind: "broadcast";
      event: unknown;
    };

const PORT = Number(process.env.PORT ?? 8787);
const REALTIME_SECRET = process.env.REALTIME_SECRET ?? "";
const PUBLISH_SECRET = process.env.REALTIME_PUBLISH_SECRET ?? "";

if (!REALTIME_SECRET) {
  // eslint-disable-next-line no-console
  console.warn("[realtime] REALTIME_SECRET is not set; auth will fail.");
}
if (!PUBLISH_SECRET) {
  // eslint-disable-next-line no-console
  console.warn("[realtime] REALTIME_PUBLISH_SECRET is not set; publishing will fail.");
}

function base64url(input: Buffer | string) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64urlDecodeToString(input: string) {
  const pad = input.length % 4;
  const padded = input + (pad === 0 ? "" : "=".repeat(4 - pad));
  const b64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(b64, "base64").toString("utf8");
}

function signPayload(payloadJson: string) {
  return base64url(crypto.createHmac("sha256", REALTIME_SECRET).update(payloadJson).digest());
}

function verifyToken(token: string): { ok: true; userId: string } | { ok: false } {
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false };

  const payloadJson = base64urlDecodeToString(parts[0]);
  const sig = parts[1];

  const expected = signPayload(payloadJson);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return { ok: false };
    if (!crypto.timingSafeEqual(a, b)) return { ok: false };
  } catch {
    return { ok: false };
  }

  let payload: AuthPayload;
  try {
    payload = JSON.parse(payloadJson) as AuthPayload;
  } catch {
    return { ok: false };
  }

  if (!payload?.userId || typeof payload.userId !== "string") return { ok: false };
  if (!payload?.exp || typeof payload.exp !== "number") return { ok: false };
  if (Date.now() > payload.exp) return { ok: false };

  return { ok: true, userId: payload.userId };
}

type Conn = {
  ws: import("ws").WebSocket;
  userId: string;
  correlationId: string;
};

let wsConnectionsActive = 0;

function emitMetric(name: string, fields: Record<string, unknown>) {
  log("info", "metric", {
    event: `metric.${name}`,
    metric: { name, ...fields },
  });
}

const server = http.createServer(async (req, res) => {
  const start = process.hrtime.bigint();
  const correlationId = getOrCreateCorrelationIdForRequest(req);
  res.setHeader("x-correlation-id", correlationId);

  if (!req.url) {
    res.statusCode = 400;
    res.end("Bad request");
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    log("warn", "request complete", {
      correlation_id: correlationId,
      http: { method: req.method ?? "", path: "", status: 400, duration_ms: Math.round(durationMs) },
    });
    return;
  }

  if (req.method === "GET" && req.url === "/health") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true }));
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    log("info", "request complete", {
      correlation_id: correlationId,
      http: { method: "GET", path: "/health", status: 200, duration_ms: Math.round(durationMs) },
    });
    return;
  }

  if (req.method === "POST" && req.url === "/publish") {
    const auth = req.headers["authorization"] ?? "";
    const expected = `Bearer ${PUBLISH_SECRET}`;
    if (!PUBLISH_SECRET || auth !== expected) {
      res.statusCode = 401;
      res.end("Unauthorized");
      const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
      log("warn", "request complete", {
        correlation_id: correlationId,
        event: "publish.unauthorized",
        http: { method: "POST", path: "/publish", status: 401, duration_ms: Math.round(durationMs) },
      });
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString("utf8");

    let body: PublishBody;
    try {
      body = JSON.parse(raw) as PublishBody;
    } catch {
      res.statusCode = 400;
      res.end("Invalid JSON");
      const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
      log("warn", "request complete", {
        correlation_id: correlationId,
        event: "publish.invalid_json",
        http: { method: "POST", path: "/publish", status: 400, duration_ms: Math.round(durationMs) },
      });
      return;
    }

    const payload = JSON.stringify({ type: "event", event: body.kind === "user" ? body.event : body.event });

    let delivered = 0;
    if (body.kind === "broadcast") {
      for (const conn of connections.values()) {
        if (conn.ws.readyState === WebSocket.OPEN) {
          conn.ws.send(payload);
          delivered += 1;
        }
      }
    } else {
      for (const conn of connections.values()) {
        if (conn.userId === body.userId && conn.ws.readyState === WebSocket.OPEN) {
          conn.ws.send(payload);
          delivered += 1;
        }
      }
    }

    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, delivered }));
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    log("info", "request complete", {
      correlation_id: correlationId,
      event: "publish.delivered",
      http: { method: "POST", path: "/publish", status: 200, duration_ms: Math.round(durationMs) },
      delivered,
      kind: body.kind,
    });

    emitMetric("ws_messages_sent_total", {
      type: "counter",
      inc: delivered,
      labels: { kind: body.kind },
    });
    return;
  }

  res.statusCode = 404;
  res.end("Not found");

  const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
  log("info", "request complete", {
    correlation_id: correlationId,
    http: { method: req.method ?? "", path: req.url, status: 404, duration_ms: Math.round(durationMs) },
  });
});

const wss = new WebSocketServer({ server, path: "/ws" });

const connections = new Map<string, Conn>();
const pendingConnections = new Map<string, { correlationId: string }>();

function getCorrelationIdForConnection(connectionId: string): string | undefined {
  return connections.get(connectionId)?.correlationId ?? pendingConnections.get(connectionId)?.correlationId;
}

function logForConnection(
  connectionId: string,
  level: LogLevel,
  msg: string,
  extra: Record<string, unknown> = {}
) {
  const correlationId = getCorrelationIdForConnection(connectionId);
  log(level, msg, {
    correlation_id: correlationId,
    connection_id: connectionId,
    ...extra,
  });
}

wss.on("connection", (ws) => {
  const id = crypto.randomUUID();
  let authedUserId: string | null = null;

  pendingConnections.set(id, { correlationId: generateCorrelationId() });

  wsConnectionsActive += 1;
  emitMetric("ws_connections_active", { type: "gauge", value: wsConnectionsActive });

  logForConnection(id, "info", "ws connection opened");

  const authTimeout = setTimeout(() => {
    emitMetric("ws_auth_failures_total", { type: "counter", inc: 1, labels: { reason: "timeout" } });
    try {
      ws.close(4001, "Auth timeout");
    } catch {
      // ignore
    }
  }, 5000);

  ws.on("message", (data) => {
    const raw = typeof data === "string" ? data : data.toString("utf8");

    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (!authedUserId) {
      if (
        !msg ||
        typeof msg !== "object" ||
        (msg as { type?: unknown }).type !== "auth" ||
        typeof (msg as { token?: unknown }).token !== "string"
      ) {
        emitMetric("ws_auth_failures_total", { type: "counter", inc: 1, labels: { reason: "invalid_format" } });
        logForConnection(id, "warn", "ws auth failed", { reason: "invalid_format" });
        try {
          ws.close(4002, "Unauthorized");
        } catch {
          // ignore
        }
        return;
      }

      const token = (msg as { token: string }).token;
      const verified = verifyToken(token);
      if (!verified.ok) {
        emitMetric("ws_auth_failures_total", { type: "counter", inc: 1, labels: { reason: "invalid_token" } });
        logForConnection(id, "warn", "ws auth failed", { reason: "invalid_token" });
        try {
          ws.close(4002, "Unauthorized");
        } catch {
          // ignore
        }
        return;
      }

      const providedCorrelationId =
        typeof (msg as { correlation_id?: unknown }).correlation_id === "string"
          ? ((msg as { correlation_id: string }).correlation_id.trim() || undefined)
          : undefined;

      authedUserId = verified.userId;

      const existing = pendingConnections.get(id)?.correlationId;
      const correlationId = providedCorrelationId ?? existing ?? generateCorrelationId();
      pendingConnections.delete(id);
      connections.set(id, { ws, userId: authedUserId, correlationId });
      clearTimeout(authTimeout);
      ws.send(JSON.stringify({ type: "ready" }));

      logForConnection(id, "info", "ws auth ok", { user_id: authedUserId });
      return;
    }
  });

  ws.on("close", () => {
    clearTimeout(authTimeout);
    connections.delete(id);
    logForConnection(id, "info", "ws connection closed", { user_id: authedUserId });
    pendingConnections.delete(id);

    wsConnectionsActive = Math.max(0, wsConnectionsActive - 1);
    emitMetric("ws_connections_active", { type: "gauge", value: wsConnectionsActive });
  });
});

server.listen(PORT, () => {
  log("info", "listening", { port: PORT });
});
