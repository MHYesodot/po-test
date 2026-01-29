import http from "node:http";
import crypto from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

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
};

const server = http.createServer(async (req, res) => {
  if (!req.url) {
    res.statusCode = 400;
    res.end("Bad request");
    return;
  }

  if (req.method === "GET" && req.url === "/health") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method === "POST" && req.url === "/publish") {
    const auth = req.headers["authorization"] ?? "";
    const expected = `Bearer ${PUBLISH_SECRET}`;
    if (!PUBLISH_SECRET || auth !== expected) {
      res.statusCode = 401;
      res.end("Unauthorized");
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
    return;
  }

  res.statusCode = 404;
  res.end("Not found");
});

const wss = new WebSocketServer({ server, path: "/ws" });

const connections = new Map<string, Conn>();

wss.on("connection", (ws) => {
  const id = crypto.randomUUID();
  let authedUserId: string | null = null;

  const authTimeout = setTimeout(() => {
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
        try {
          ws.close(4002, "Unauthorized");
        } catch {
          // ignore
        }
        return;
      }

      authedUserId = verified.userId;
      connections.set(id, { ws, userId: authedUserId });
      clearTimeout(authTimeout);
      ws.send(JSON.stringify({ type: "ready" }));
      return;
    }
  });

  ws.on("close", () => {
    clearTimeout(authTimeout);
    connections.delete(id);
  });
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[realtime] listening on :${PORT}`);
});
