import { getGitHostingBrowseBaseUrl } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

type BrowseFetchJsonOpts = {
  method: "GET";
  path: string;
  searchParams?: Record<string, string | number | boolean | null | undefined>;
  accept?: string;
  internalUserId?: string | null;
  req?: Request;
};

function applySearchParams(url: URL, params: BrowseFetchJsonOpts["searchParams"]) {
  if (!params) return;
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    url.searchParams.set(k, String(v));
  }
}

export async function ghBrowseFetchJson<T = unknown>(opts: BrowseFetchJsonOpts): Promise<T> {
  const url = new URL(opts.path, getGitHostingBrowseBaseUrl());
  applySearchParams(url, opts.searchParams);

  const internalApiKey = getGitHostingInternalApiKey();
  const internalHeaders = opts.internalUserId && internalApiKey
    ? buildGitHostingInternalHeaders({
        apiKey: internalApiKey,
        internalUserId: opts.internalUserId,
        req: opts.req,
      })
    : {};

  const res = await fetch(url, {
    method: opts.method,
    headers: {
      accept: opts.accept ?? "application/json",
      ...internalHeaders,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`browse_error:${res.status}:${body.slice(0, 200)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return (await res.json()) as T;
}
