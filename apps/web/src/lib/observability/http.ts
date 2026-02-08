import { NextResponse } from "next/server";

import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

export function createApiResponder(req: Request, methodOverride?: string) {
  const startMs = Date.now();
  const correlationId = getOrCreateCorrelationIdFromRequest(req);
  const url = new URL(req.url);
  const method = methodOverride ?? req.method;

  const json = (payload: unknown, status = 200) => {
    logJson("info", "http.api", {
      correlationId,
      method,
      path: url.pathname,
      status,
      durationMs: Date.now() - startMs,
    });
    const res = NextResponse.json(payload, { status });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  };

  const error = (err: unknown, status = 500, payload: unknown = { error: "internal_error" }) => {
    logJson("error", "http.api_error", {
      correlationId,
      method,
      path: url.pathname,
      status,
      durationMs: Date.now() - startMs,
      error: serializeError(err),
    });
    return json(payload, status);
  };

  return { correlationId, url, json, error };
}
