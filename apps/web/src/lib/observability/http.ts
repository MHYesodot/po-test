import { NextResponse } from "next/server";

import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

export function createApiResponder(req: Request, methodOverride?: string) {
  const startMs = Date.now();
  const correlationId = getOrCreateCorrelationIdFromRequest(req);
  const url = new URL(req.url);
  const method = methodOverride ?? req.method;

  const service = "web";
  const env = process.env.NODE_ENV === "production" ? "prod" : process.env.NODE_ENV === "test" ? "ci" : "dev";

  const json = (payload: unknown, status = 200) => {
    logJson("info", "http.api", {
      service,
      env,
      msg: "request complete",
      correlation_id: correlationId,
      http: {
        method,
        path: url.pathname,
        status,
        duration_ms: Date.now() - startMs,
      },
    });
    const res = NextResponse.json(payload, { status });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  };

  const error = (err: unknown, status = 500, payload: unknown = { error: "internal_error" }) => {
    logJson("error", "http.api_error", {
      service,
      env,
      msg: "request failed",
      correlation_id: correlationId,
      http: {
        method,
        path: url.pathname,
        status,
        duration_ms: Date.now() - startMs,
      },
      error: serializeError(err),
    });
    return json(payload, status);
  };

  return { correlationId, url, json, error };
}
