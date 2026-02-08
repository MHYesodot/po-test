import { NextResponse } from "next/server";

import { browseTree } from "@/lib/ghBrowse";
import { getInternalUserIdFromSession } from "@/lib/internalUser";
import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const startMs = Date.now();
  const correlationId = getOrCreateCorrelationIdFromRequest(req);
  let statusCode = 200;

  const url = new URL(req.url);
  const owner = (url.searchParams.get("owner") ?? "").trim();
  const name = (url.searchParams.get("name") ?? "").trim();
  const ref = (url.searchParams.get("ref") ?? "").trim();
  const path = (url.searchParams.get("path") ?? "").trim();

  if (!owner || !name) {
    statusCode = 400;
    const res = NextResponse.json({ error: "invalid_request" }, { status: statusCode });
    res.headers.set("x-correlation-id", correlationId);
    logJson("info", "http.api", {
      correlationId,
      method: "GET",
      path: url.pathname,
      status: statusCode,
      durationMs: Date.now() - startMs,
    });
    return res;
  }

  const internalUserId = await getInternalUserIdFromSession();

  try {
    const tree = await browseTree({
      owner,
      name,
      ref: ref || undefined,
      path: path || undefined,
      withLastCommit: false,
      internalUserId,
    });
    const res = NextResponse.json(tree);
    res.headers.set("x-correlation-id", correlationId);
    return res;
  } catch (err: unknown) {
    const status =
      typeof err === "object" && err && "status" in err && typeof (err as { status?: unknown }).status === "number"
        ? ((err as { status: number }).status ?? 500)
        : 500;

    statusCode = status;

    logJson("error", "http.api_error", {
      correlationId,
      method: "GET",
      path: url.pathname,
      status,
      durationMs: Date.now() - startMs,
      error: serializeError(err),
    });

    const res = NextResponse.json({ error: "browse_failed" }, { status });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  } finally {
    logJson("info", "http.api", {
      correlationId,
      method: "GET",
      path: url.pathname,
      status: statusCode,
      durationMs: Date.now() - startMs,
    });
  }
}
