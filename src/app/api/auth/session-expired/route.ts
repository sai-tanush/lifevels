import { NextResponse } from "next/server";
import { resolveAppUrl } from "@/lib/auth/google-signin";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { getRequestOrigin } from "@/server/integrations/google/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Clears a stale session cookie and sends the person back to sign in. */
export async function GET(request: Request) {
  const login = new URL("/login", resolveAppUrl(getRequestOrigin(request)));
  login.searchParams.set("error", "session_expired");
  const response = NextResponse.redirect(login);
  response.cookies.delete({ name: SESSION_COOKIE, path: "/" });
  return response;
}
