import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";

async function proxyToInternal(req: Request): Promise<Response> {
  const origin = new URL(req.url).origin;
  const url = new URL("/api/internal/messages/forward", origin);

  const cookie = req.headers.get("cookie") ?? "";
  const contentType = req.headers.get("content-type");
  const correlationId = req.headers.get("x-correlation-id");

  const headers: Record<string, string> = {
    accept: req.headers.get("accept") ?? "application/json",
  };
  if (cookie) headers.cookie = cookie;
  if (contentType) headers["content-type"] = contentType;
  if (correlationId) headers["x-correlation-id"] = correlationId;

  const body = await req.arrayBuffer();
  return fetch(url, { method: "POST", headers, body, cache: "no-store" });
}

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ ok: false }, 401);

    const res = await proxyToInternal(req);
    return api.response(res);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
