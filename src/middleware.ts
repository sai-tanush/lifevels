import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken, type SessionPayload } from "@/lib/auth/session";
import { isTestLoginEnabled } from "@/lib/auth/test-login";

const USER_HEADER = "x-planvell-user";
const SESSION_VERSION_HEADER = "x-planvell-sv";

const AUTH_PAGES = new Set([
  "/login",
  "/signup",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
]);

function forwardedHeaders(request: NextRequest, session: SessionPayload | null): Headers {
  const headers = new Headers(request.headers);
  headers.delete(USER_HEADER);
  headers.delete(SESSION_VERSION_HEADER);
  if (session) {
    headers.set(USER_HEADER, session.userId);
    headers.set(SESSION_VERSION_HEADER, String(session.sessionVersion));
  }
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

  if (
    !authed &&
    !isAuthPage &&
    !isSignInFlow &&
    !isSessionExpired &&
    !isTestLogin &&
    !isStravaWebhook &&
    !isAgentApi &&
    !isAgentMcp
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

  const response = NextResponse.next({
    request: { headers: forwardedHeaders(request, session) },
  });
  if (
    isAuthPage ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/settings/account" ||
    isAgentApi ||
    isAgentMcp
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
