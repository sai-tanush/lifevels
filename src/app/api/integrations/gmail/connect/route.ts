import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  buildGmailAuthUrl,
  createPkcePair,
  getGmailAccess,
  isGmailConfigured,
  resolveGmailRedirectUri,
} from "@/server/integrations/gmail";
import { getRequestOrigin, isSecureRequest } from "@/server/integrations/google/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "gmail_oauth_state";

export async function GET(request: Request) {
  const access = await getGmailAccess();
  if (!access.allowed) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const origin = getRequestOrigin(request);
  const settingsUrl = new URL("/settings/integrations", origin);
  if (!isGmailConfigured()) {
    settingsUrl.searchParams.set("error", "gmail_not_configured");
    return NextResponse.redirect(settingsUrl);
  }

  const redirectUri = resolveGmailRedirectUri(origin);
  const state = crypto.randomBytes(24).toString("base64url");
  const { codeVerifier, codeChallenge } = createPkcePair();
  const url = buildGmailAuthUrl({ state, codeChallenge, redirectUri });
  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_STATE_COOKIE, JSON.stringify({ state, codeVerifier }), {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/integrations/gmail",
    maxAge: 600,
    secure: isSecureRequest(request),
  });
  return response;
}
