import { buildGitHostingInternalHeaders, requireGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

export function getGitHostingStorageBaseUrl(): string {
  return process.env.GH_STORAGE_INTERNAL_BASE_URL ?? "http://localhost:7104";
}

type StorageFetchJsonOpts = {
  req?: Request;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  searchParams?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  accept?: string;
};

type StorageFetchOpts = {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  search?: string;
  headers?: HeadersInit;
  body?: BodyInit | null;
  /** Used for streaming request bodies in Node fetch. */
  duplex?: "half";
};

function applySearchParams(url: URL, params: StorageFetchJsonOpts["searchParams"]) {
  if (!params) return;
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    url.searchParams.set(k, String(v));
  }
}

export async function ghStorageFetchJson<T = unknown>(opts: StorageFetchJsonOpts): Promise<T> {
  const apiKey = requireGitHostingInternalApiKey();

  const url = new URL(opts.path, getGitHostingStorageBaseUrl());
  applySearchParams(url, opts.searchParams);

  const headers: Record<string, string> = {
    accept: opts.accept ?? "application/json",
    ...buildGitHostingInternalHeaders({ apiKey, req: opts.req }),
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

/**
 * Streaming-safe gh-storage fetch wrapper.
 *
 * Use this when you need the raw Response body (e.g. git smart-http proxy).
 * For JSON internal endpoints, prefer ghStorageFetchJson.
 */
export async function ghStorageFetch(opts: StorageFetchOpts): Promise<Response> {
  const url = new URL(opts.path, getGitHostingStorageBaseUrl());
  if (opts.search !== undefined) url.search = opts.search;

  const init: RequestInit = {
    method: opts.method,
    headers: opts.headers,
    body: opts.body,
    cache: "no-store",
  };

  if (opts.duplex) {
    // Node fetch streaming requirement.
    (init as unknown as { duplex?: "half" }).duplex = opts.duplex;
  }

  try {
    return await fetch(url, init);
  } catch (err) {
    const e = new Error(
      `upstream_unreachable:${url.toString()}:${err instanceof Error ? err.message : String(err)}`,
    ) as Error & { cause?: unknown };
    e.cause = err;
    throw e;
  }
}
