import { getGitHostingRouterBaseUrl } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, requireGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

type RouterFetchJsonOpts = {
  req?: Request;
  method: "GET";
  path: string;
  searchParams?: Record<string, string | number | boolean | null | undefined>;
  accept?: string;
};

function applySearchParams(url: URL, params: RouterFetchJsonOpts["searchParams"]) {
  if (!params) return;
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    url.searchParams.set(k, String(v));
  }
}

export async function ghRouterFetchJson<T = unknown>(opts: RouterFetchJsonOpts): Promise<T> {
  const apiKey = requireGitHostingInternalApiKey();

  const url = new URL(opts.path, getGitHostingRouterBaseUrl());
  applySearchParams(url, opts.searchParams);

  const headers: Record<string, string> = {
    accept: opts.accept ?? "application/json",
    ...buildGitHostingInternalHeaders({ apiKey, req: opts.req }),
  };

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: opts.method,
      headers,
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

export async function ghRouterFetchHealthz(opts?: { signal?: AbortSignal }): Promise<Response> {
  const url = new URL("/healthz", getGitHostingRouterBaseUrl());
  return await fetch(url, {
    method: "GET",
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: opts?.signal,
  });
}
