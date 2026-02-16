import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingBrowseBaseUrl } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";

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
  const { owner, name, path } = await params;
  const [ref, ...rest] = path;
  const filePath = rest.join("/");

  if (!ref || !filePath) {
    return new Response("not found", { status: 404 });
  }

  const session = await getServerSession(authOptions);
  const email = session?.user?.email ?? null;
  const me = email ? await prisma.user.findUnique({ where: { email }, select: { id: true } }) : null;

  const incomingUrl = new URL(req.url);
  const baseUrl = getGitHostingBrowseBaseUrl();
  const upstream = new URL(`/by-name/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/raw`, baseUrl);
  upstream.searchParams.set("ref", ref);
  upstream.searchParams.set("path", filePath);

  // preserve client cache-busting query params if any
  for (const [k, v] of incomingUrl.searchParams.entries()) {
    if (k === "ref" || k === "path") continue;
    upstream.searchParams.set(k, v);
  }

  const headers = filterRequestHeaders(req.headers);
  headers.set("accept", headers.get("accept") ?? "application/octet-stream");
  const internalApiKey = getGitHostingInternalApiKey();
  if (me?.id && internalApiKey) {
    const internalHeaders = buildGitHostingInternalHeaders({ apiKey: internalApiKey, req, internalUserId: me.id });
    for (const [k, v] of Object.entries(internalHeaders)) {
      headers.set(k, v);
    }
  }

  const resp = await fetch(upstream, {
    method: "GET",
    headers,
    cache: "no-store",
  });

  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: filterResponseHeaders(resp.headers),
  });
}
