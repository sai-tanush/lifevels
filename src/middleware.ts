import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session";
import { isTestLoginEnabled } from "@/lib/auth/test-login";

const USER_HEADER = "x-planvell-user";

function forwardedHeaders(request: NextRequest, userId: string | null): Headers {
  const headers = new Headers(request.headers);
  headers.delete(USER_HEADER);
  if (userId) headers.set(USER_HEADER, userId);
  return headers;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);
  const authed = Boolean(session);
  const isLogin = pathname === "/login";
  // Google sign-in must be reachable before there is a session.
  const isSignInFlow = pathname === "/api/auth/google" || pathname.startsWith("/api/auth/google/");
  const isSessionExpired = pathname === "/api/auth/session-expired";
  const isTestLogin = pathname === "/api/auth/test-login" && isTestLoginEnabled();
  // Strava posts app-wide webhook events without a user session.
  const isStravaWebhook = pathname === "/api/integrations/strava/webhook";

  if (
    !authed &&
    !isLogin &&
    !isSignInFlow &&
    !isSessionExpired &&
    !isTestLogin &&
    !isStravaWebhook
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname !== "/") {
      url.searchParams.set("next", `${pathname}${search}`);
    }
    return NextResponse.redirect(url);
  }

  if (authed && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next({
    request: { headers: forwardedHeaders(request, session?.userId ?? null) },
  });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|robots.txt|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|woff2?|txt)$).*)",
  ],
};
