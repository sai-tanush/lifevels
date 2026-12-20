import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  buildAuthUrl,
  createOAuthClient,
  isGoogleConfigured,
  resolveRedirectUri,
} from "@/server/integrations/google";
import { getRequestOrigin, isSecureRequest } from "@/server/integrations/google/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "g_oauth_state";

export async function GET(request: Request) {
  const origin = getRequestOrigin(request);
  const settingsUrl = new URL("/settings/integrations", origin);
  if (!isGoogleConfigured()) {
    settingsUrl.searchParams.set("error", "not_configured");
    return NextResponse.redirect(settingsUrl);
  }

  const redirectUri = resolveRedirectUri(origin);
  const client = createOAuthClient(redirectUri);
  const state = crypto.randomBytes(24).toString("base64url");
  const url = buildAuthUrl(client, state);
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
