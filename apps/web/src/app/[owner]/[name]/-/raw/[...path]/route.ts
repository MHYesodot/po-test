import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { ghBrowseFetch } from "@/lib/gitHostingBrowseClient";
import { createApiResponder } from "@/lib/observability/http";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

function filterRequestHeaders(headers: Headers) {
  const out = new Headers();

  const pass = [
    "accept",
    "range",
    "if-range",
    "user-agent",
    "accept-encoding",
    "x-forwarded-for",
    "x-real-ip",
    "cf-connecting-ip",
  ];

  for (const key of pass) {
    const value = headers.get(key);
    if (value) out.set(key, value);
  }

  return out;
}

function filterResponseHeaders(headers: Headers) {
  const out = new Headers();

  for (const [key, value] of headers.entries()) {
    const k = key.toLowerCase();
    if (["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers", "transfer-encoding", "upgrade"].includes(k)) {
      continue;
    }
    out.set(key, value);
  }

  if (!out.has("cache-control")) out.set("cache-control", "no-store");
  return out;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ owner: string; name: string; path: string[] }> },
) {
  const api = createApiResponder(req, "GET");
  const { owner, name, path } = await params;
  const [ref, ...rest] = path;
  const filePath = rest.join("/");

  if (!ref || !filePath) {
    return api.response(new Response("not found", { status: 404 }));
  }

  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);

  const incomingUrl = new URL(req.url);
  const extraSearchParams: Record<string, string> = {};
  for (const [k, v] of incomingUrl.searchParams.entries()) {
    if (k === "ref" || k === "path") continue;
    extraSearchParams[k] = v;
  }

  const headers = filterRequestHeaders(req.headers);
  const accept = headers.get("accept") ?? "application/octet-stream";
  const resp = await ghBrowseFetch({
    req,
    method: "GET",
    path: `/by-name/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/raw`,
    internalUserId: me?.id ?? null,
    headers,
    accept,
    searchParams: {
      ref,
      path: filePath,
      ...extraSearchParams,
    },
  });

  return api.response(
    new Response(resp.body, {
      status: resp.status,
      statusText: resp.statusText,
      headers: filterResponseHeaders(resp.headers),
    }),
  );
}
