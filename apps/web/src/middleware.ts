import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

const AUTH_ROUTE = "/auth";

const RESERVED_TOP_LEVEL = new Set([
  "auth",
  "api",
  "_next",
  "git",
  "git-hosting",
  "settings",
  "admin",
  "messages",
  "notifications",
  "friends",
  "post",
  "projects",
  "spaces",
  "u",
  "about",
  "accessibility",
  "advertising",
  "business",
  "privacy",
  "terms",
]);

function isRepoBrowsePath(pathname: string) {
  // Repo browsing uses the root-level dynamic routes:
  //   /:owner/:name
  //   /:owner/:name/-/...
  // Keep the allowlist tight by excluding known top-level app routes.
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length < 2) return false;
  if (RESERVED_TOP_LEVEL.has(parts[0])) return false;
  return true;
}

function isPublicPath(pathname: string) {
  if (pathname === AUTH_ROUTE) return true;
  if (pathname.startsWith("/api/auth")) return true;

  // Push subscription bootstrap can happen before login.
  if (pathname === "/api/push/public-key") return true;

  // Git Smart HTTP is served via /git/* and must never redirect to an interactive login.
  // The storage backend enforces auth via Authorization headers.
  if (pathname === "/git" || pathname.startsWith("/git/")) return true;

  // Git repo browser should be reachable when logged out for PUBLIC repos.
  // Private/Internal repos still resolve to 404 via browse-service authorization.
  if (isRepoBrowsePath(pathname)) return true;

  // PWA / installability assets
  if (pathname === "/manifest.webmanifest") return true;
  if (pathname === "/sw.js") return true;
  if (pathname === "/icon" || pathname.startsWith("/icon/")) return true;
  if (pathname === "/apple-icon" || pathname.startsWith("/apple-icon/")) return true;

  // Next.js internals + static assets
  if (pathname.startsWith("/_next")) return true;
  if (pathname.startsWith("/favicon")) return true;
  if (pathname.startsWith("/robots.txt")) return true;
  if (pathname.startsWith("/sitemap")) return true;

  return false;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const incomingCorrelationId = req.headers.get("x-correlation-id") || req.headers.get("x-request-id");
  const correlationId = incomingCorrelationId && incomingCorrelationId.trim() ? incomingCorrelationId : crypto.randomUUID();

  if (isPublicPath(pathname)) {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-correlation-id", correlationId);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (token) {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-correlation-id", correlationId);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("x-correlation-id", correlationId);
    return res;
  }

  // Use a relative callbackUrl so we don't accidentally drop it due to origin mismatches
  // (e.g. user visits via 127.0.0.1 but proxy reports localhost).
  const callbackUrl = `${req.nextUrl.pathname}${req.nextUrl.search}`;

  const url = req.nextUrl.clone();
  url.pathname = AUTH_ROUTE;
  url.searchParams.set("callbackUrl", callbackUrl);
  const res = NextResponse.redirect(url);
  res.headers.set("x-correlation-id", correlationId);
  return res;
}

export const config = {
  matcher: [
    // Apply to all routes except Next.js static files.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
