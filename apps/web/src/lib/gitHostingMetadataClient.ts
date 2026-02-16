import { getGitHostingMetadataBaseUrl } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, requireGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

type MetadataFetchJsonOpts = {
  req?: Request;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  searchParams?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  accept?: string;
};

function applySearchParams(url: URL, params: MetadataFetchJsonOpts["searchParams"]) {
  if (!params) return;
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    url.searchParams.set(k, String(v));
  }
}

export async function ghMetadataFetchJson<T = unknown>(opts: MetadataFetchJsonOpts): Promise<T> {
  const apiKey = requireGitHostingInternalApiKey();

  const url = new URL(opts.path, getGitHostingMetadataBaseUrl());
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

export async function ghMetadataFetchHealthz(opts?: { signal?: AbortSignal }): Promise<Response> {
  const url = new URL("/healthz", getGitHostingMetadataBaseUrl());
  return await fetch(url, {
    method: "GET",
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: opts?.signal,
  });
}
