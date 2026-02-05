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

  if (isPublicPath(pathname)) return NextResponse.next();

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (token) return NextResponse.next();

  const forwardedHost = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto");
  const publicUrl = forwardedHost
    ? `${forwardedProto ?? req.nextUrl.protocol.replace(":", "")}://${forwardedHost}${req.nextUrl.pathname}${req.nextUrl.search}`
    : req.nextUrl.href;

  const url = req.nextUrl.clone();
  url.pathname = AUTH_ROUTE;
  url.searchParams.set("callbackUrl", publicUrl);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Apply to all routes except Next.js static files.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
