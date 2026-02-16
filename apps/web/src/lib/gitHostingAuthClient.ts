import { buildGitHostingInternalHeaders, requireGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export function getGitHostingAuthBaseUrl(): string {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

type GhAuthFetchJsonOpts = {
  req?: Request;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  searchParams?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  actorUserId?: string | null;
  accept?: string;
};

type GhAuthFetchOpts = {
  req?: Request;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  searchParams?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  actorUserId?: string | null;
  accept?: string;
};

function applySearchParams(url: URL, params: GhAuthFetchJsonOpts["searchParams"]) {
  if (!params) return;
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    url.searchParams.set(k, String(v));
  }
}

/**
 * Streaming-safe gh-auth fetch wrapper.
 *
 * Use this when you need the raw Response body (e.g. NDJSON export).
 * For JSON endpoints, prefer ghAuthFetchJson.
 */
export async function ghAuthFetch(opts: GhAuthFetchOpts): Promise<Response> {
  const apiKey = requireGitHostingInternalApiKey();

  const url = new URL(opts.path, getGitHostingAuthBaseUrl());
  applySearchParams(url, opts.searchParams);

  const headers: Record<string, string> = {
    accept: opts.accept ?? "application/json",
    ...buildGitHostingInternalHeaders({
      apiKey,
      req: opts.req,
      actorUserId: opts.actorUserId ?? null,
    }),
  };

  const hasBody = opts.body !== undefined;
  const body = hasBody ? JSON.stringify(opts.body) : undefined;
  if (hasBody) headers["content-type"] = "application/json";

  try {
    return await fetch(url.toString(), {
      method: opts.method,
      headers,
      body,
      cache: "no-store",
    });
  } catch (err) {
    const e = new Error(
      `upstream_unreachable:${url.toString()}:${err instanceof Error ? err.message : String(err)}`,
    ) as Error & { cause?: unknown };
    e.cause = err;
    throw e;
  }
}

export async function ghAuthFetchJson<T = unknown>(opts: GhAuthFetchJsonOpts): Promise<T> {
  const apiKey = requireGitHostingInternalApiKey();

  const url = new URL(opts.path, getGitHostingAuthBaseUrl());
  applySearchParams(url, opts.searchParams);

  const headers: Record<string, string> = {
    accept: opts.accept ?? "application/json",
    ...buildGitHostingInternalHeaders({
      apiKey,
      req: opts.req,
      actorUserId: opts.actorUserId ?? null,
    }),
  };

  const hasBody = opts.body !== undefined;
  const body = hasBody ? JSON.stringify(opts.body) : undefined;
  if (hasBody) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: opts.method,
      headers,
      body,
      cache: "no-store",
    });
  } catch (err) {
    const e = new Error(
      `upstream_unreachable:${url.toString()}:${err instanceof Error ? err.message : String(err)}`,
    ) as Error & { cause?: unknown };
    e.cause = err;
    throw e;
  }

  const text = await res.text().catch(() => "");
  if (!res.ok) {
    const e = new Error(`upstream_error:${res.status}:${text.slice(0, 500)}`) as Error & {
      status?: number;
      body?: string;
      url?: string;
    };
    e.status = res.status;
    e.body = text;
    e.url = url.toString();
    throw e;
  }

  if (!text.trim()) return {} as T;

  try {
    return JSON.parse(text) as T;
  } catch {
    const e = new Error(`upstream_invalid_json:${res.status}:${text.slice(0, 200)}`) as Error & {
      status?: number;
      body?: string;
      url?: string;
    };
    e.status = res.status;
    e.body = text;
    e.url = url.toString();
    throw e;
  }
}

export async function ghAuthFetchHealthz(opts?: { signal?: AbortSignal }): Promise<Response> {
  const url = new URL("/healthz", getGitHostingAuthBaseUrl());
  return await fetch(url, {
    method: "GET",
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: opts?.signal,
  });
}
