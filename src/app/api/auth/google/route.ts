import crypto from "node:crypto";
import { Auth, google } from "googleapis";
import { NextResponse } from "next/server";
import {
  GOOGLE_SIGNIN_SCOPES,
  GOOGLE_SIGNIN_STATE_COOKIE,
  isGoogleSignInConfigured,
  resolveAppUrl,
  safeAdminNextPath,
  safeNextPath,
  signInRedirectUri,
} from "@/lib/auth/google-signin";
import { getAdminUser } from "@/server/admin/guard";
import { getRequestOrigin, isSecureRequest } from "@/server/integrations/google/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts Google sign-in: state + PKCE in a short-lived cookie, then off to Google. */
export async function GET(request: Request) {
  const origin = getRequestOrigin(request);
  const params = new URL(request.url).searchParams;
  if (!isGoogleSignInConfigured()) {
    const login = new URL("/login", resolveAppUrl(origin));
    login.searchParams.set("error", "not_configured");
    return NextResponse.redirect(login);
  }

  const admin = params.get("reauth") === "1" ? await getAdminUser() : null;
  const reauth = Boolean(admin);
  const next = reauth ? safeAdminNextPath(params.get("next")) : safeNextPath(params.get("next"));

  const client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID?.trim(),
    process.env.GOOGLE_CLIENT_SECRET?.trim(),
    signInRedirectUri(origin),
  );
  const state = crypto.randomBytes(24).toString("base64url");
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const url = client.generateAuthUrl({
    scope: GOOGLE_SIGNIN_SCOPES,
    state,
    prompt: reauth ? "login" : "select_account",
    code_challenge_method: Auth.CodeChallengeMethod.S256,
    code_challenge: codeChallenge,
  });

  const response = NextResponse.redirect(url);
  response.cookies.set(
    GOOGLE_SIGNIN_STATE_COOKIE,
    JSON.stringify({ state, codeVerifier, next, ...(reauth ? { reauth: true } : {}) }),
    {
      httpOnly: true,
      sameSite: "lax",
      path: "/api/auth/google",
      maxAge: 600,
      secure: isSecureRequest(request),
    },
  );
  return response;
}
