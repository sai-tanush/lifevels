import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getRequestOrigin, isSecureRequest } from "@/server/integrations/google/request";
import {
  buildStravaAuthUrl,
  isStravaConfigured,
  resolveStravaRedirectUri,
} from "@/server/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "s_oauth_state";

export async function GET(request: Request) {
  const origin = getRequestOrigin(request);
  const settingsUrl = new URL("/settings/integrations", origin);
  if (!isStravaConfigured()) {
    settingsUrl.searchParams.set("error", "strava_not_configured");
    return NextResponse.redirect(settingsUrl);
  }

  const redirectUri = resolveStravaRedirectUri(origin);
  const state = crypto.randomBytes(24).toString("base64url");
  const url = buildStravaAuthUrl(state, redirectUri);
  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure: isSecureRequest(request),
  });
  return response;
}
