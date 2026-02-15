export const runtime = "nodejs";

function getStorageInternalBaseUrl() {
  return process.env.GH_STORAGE_INTERNAL_BASE_URL ?? "http://localhost:7104";
}

function filterRequestHeaders(headers: Headers) {
  // Forward only what we need for git smart http.
  const out = new Headers();

  const pass = [
    "accept",
    "content-type",
    "content-length",
    "authorization",
    // Partial content support (some clients / proxies rely on this)
    "range",
    "if-range",
    // Client IP propagation for downstream logging/rate limiting
    "x-forwarded-for",
    "x-real-ip",
    "cf-connecting-ip",
    // Git protocol v2 negotiation
    "git-protocol",
    // Some git clients use 100-continue for large pushes
    "expect",
    "user-agent",
    "accept-encoding",
  ];

  for (const key of pass) {
    const value = headers.get(key);
    if (value) out.set(key, value);
  }

  // Defense in depth: never forward internal trust headers.
  // (Even though the allowlist above excludes them, keep this explicit.)
  for (const [key] of out.entries()) {
    if (key.toLowerCase().startsWith('x-internal-')) out.delete(key);
  }

  return out;
}

function filterResponseHeaders(headers: Headers) {
  const out = new Headers();

  for (const [key, value] of headers.entries()) {
    const k = key.toLowerCase();
    // Hop-by-hop headers are not allowed to be forwarded.
    if (["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers", "transfer-encoding", "upgrade"].includes(k)) {
      continue;
    }
    out.set(key, value);
  }

  // Safer default
  if (!out.has("cache-control")) out.set("cache-control", "no-store");

  return out;
}

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const incomingUrl = new URL(req.url);

  const storageBase = getStorageInternalBaseUrl();
  const upstream = new URL(storageBase);
  upstream.pathname = `/git/${path.map(encodeURIComponent).join("/")}`;
  upstream.search = incomingUrl.search;

  const headers = filterRequestHeaders(req.headers);

  const init: RequestInit = {
    method: req.method,
    headers,
    // Git clients send POST bodies; stream it through.
    body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
    cache: "no-store",
    // @ts-expect-error Node fetch streaming requirement
    duplex: "half",
  };

  const resp = await fetch(upstream, init);

  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: filterResponseHeaders(resp.headers),
  });
}

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, ctx);
}

export async function POST(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, ctx);
}
