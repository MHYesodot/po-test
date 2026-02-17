import { NextResponse } from "next/server";

import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";
import { logJson, serializeError } from "@/lib/observability/logger";

function statusClass(status: number): string {
  return `${Math.floor(status / 100)}xx`;
}

function inferErrorClass(status: number): "validation" | "auth" | "db" | "upstream" | "unknown" {
  if (status === 400) return "validation";
  if (status === 401 || status === 403) return "auth";
  if (status === 502 || status === 503 || status === 504) return "upstream";
  return "unknown";
}

export function createApiResponder(req: Request, methodOverride?: string) {
  const startMs = Date.now();
  const correlationId = getOrCreateCorrelationIdFromRequest(req);
  const url = new URL(req.url);
  const method = methodOverride ?? req.method;

  const service = "web";
  const env = process.env.CI ? "ci" : process.env.NODE_ENV === "production" ? "prod" : "dev";

  const emitHttpMetrics = (status: number) => {
    const route = url.pathname;
    const sClass = statusClass(status);

    logJson("info", "metric.http_requests_total", {
      service,
      env,
      msg: "metric",
      correlation_id: correlationId,
      metric: {
        name: "http_requests_total",
        type: "counter",
        inc: 1,
        labels: { method, route, status_class: sClass },
      },
    });

    logJson("info", "metric.http_request_duration_ms", {
      service,
      env,
      msg: "metric",
      correlation_id: correlationId,
      metric: {
        name: "http_request_duration_ms",
        type: "histogram",
        observe: Date.now() - startMs,
        labels: { method, route },
      },
    });

    if (status >= 400) {
      logJson("info", "metric.http_errors_total", {
        service,
        env,
        msg: "metric",
        correlation_id: correlationId,
        metric: {
          name: "http_errors_total",
          type: "counter",
          inc: 1,
          labels: { method, route, status_class: sClass, error_class: inferErrorClass(status) },
        },
      });
    }
  };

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
    emitHttpMetrics(status);
    const res = NextResponse.json(payload, { status });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  };

  const response = (res: Response) => {
    const status = typeof res.status === "number" ? res.status : 200;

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
    emitHttpMetrics(status);

    try {
      res.headers.set("x-correlation-id", correlationId);
    } catch {
      // ignore
    }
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

  return { correlationId, url, json, response, error };
}
