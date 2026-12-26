import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken, type SessionPayload } from "@/lib/auth/session";
import { isTestLoginEnabled } from "@/lib/auth/test-login";

const USER_HEADER = "x-lifevels-user";
const SESSION_VERSION_HEADER = "x-lifevels-sv";
const PATH_HEADER = "x-lifevels-path";

function isAdminPath(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/api/admin" ||
    pathname.startsWith("/api/admin/")
  );
}

const AUTH_PAGES = new Set([
  "/login",
  "/signup",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
]);

// Public marketing and SEO routes reachable without a session.
const PUBLIC_PATHS = new Set([
  "/",
  "/privacy",
  "/terms",
  "/robots.txt",
  "/sitemap.xml",
  "/opengraph-image",
  "/twitter-image",
  "/hairline/kernel.js",
  "/hairline/level-stair.js",
]);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/hairline/")) return true;
  // Allow the canonical trailing-slash variant (Next redirects it to the
  // slashless route), while keeping every other path exact.
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return PUBLIC_PATHS.has(pathname.slice(0, -1));
  }
  return false;
}

function forwardedHeaders(request: NextRequest, session: SessionPayload | null): Headers {
  const headers = new Headers(request.headers);
  headers.delete(USER_HEADER);
  headers.delete(SESSION_VERSION_HEADER);
  headers.delete(PATH_HEADER);
  if (session) {
    headers.set(USER_HEADER, session.userId);
    headers.set(SESSION_VERSION_HEADER, String(session.sessionVersion));
  }
  // Always the verified pathname only: never a client-supplied value or query.
  headers.set(PATH_HEADER, request.nextUrl.pathname);
  return headers;
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);
  const authed = Boolean(session);
  const isAuthPage = AUTH_PAGES.has(pathname);
  // Google sign-in must be reachable before there is a session.
  const isSignInFlow = pathname === "/api/auth/google" || pathname.startsWith("/api/auth/google/");
  const isSessionExpired = pathname === "/api/auth/session-expired";
  const isTestLogin = pathname === "/api/auth/test-login" && isTestLoginEnabled();
  // Strava posts app-wide webhook events without a user session.
  const isStravaWebhook = pathname === "/api/integrations/strava/webhook";
  // /api/v1 authenticates itself (bearer token or session cookie).
  const isAgentApi = pathname === "/api/v1" || pathname.startsWith("/api/v1/");
  // /api/mcp authenticates itself with an API bearer token.
  const isAgentMcp = pathname === "/api/mcp";
  // Client error beacons work signed out: no session cookie is required.
  const isErrorBeacon = pathname === "/api/errors";

  if (
    !authed &&
    !isAuthPage &&
    !isPublicPath(pathname) &&
    !isSignInFlow &&
    !isSessionExpired &&
    !isTestLogin &&
    !isStravaWebhook &&
    !isAgentApi &&
    !isAgentMcp &&
    !isErrorBeacon
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname !== "/") {
      url.searchParams.set("next", `${pathname}${search}`);
    }
    return NextResponse.redirect(url);
  }

  if (authed && isAuthPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (authed && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const response = NextResponse.next({
    request: { headers: forwardedHeaders(request, session) },
  });
  if (isAdminPath(pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  if (
    isAuthPage ||
    isAdminPath(pathname) ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/settings/account" ||
    isAgentApi ||
    isAgentMcp ||
    isErrorBeacon
  ) {
    return noStore(response);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|robots.txt|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|woff2?|txt)$).*)",
  ],
};
