import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  exchangeGmailCode,
  fetchGmailProfileEmail,
  getGmailAccess,
  isGmailConfigured,
  resolveGmailRedirectUri,
  saveGmailTokens,
  syncGmailAlerts,
  updateGmailSettings,
} from "@/server/integrations/gmail";
import { getRequestOrigin } from "@/server/integrations/google/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "gmail_oauth_state";

function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function readStoredState(request: Request): { state: string; codeVerifier: string } | null {
  const raw = readCookie(request, STATE_COOKIE);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { state?: unknown; codeVerifier?: unknown };
    if (typeof parsed.state !== "string" || typeof parsed.codeVerifier !== "string") return null;
    return { state: parsed.state, codeVerifier: parsed.codeVerifier };
  } catch {
    return null;
  }
}

function sameValue(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function redirectToSettings(origin: string, params: Record<string, string>) {
  const url = new URL("/settings/integrations", origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = NextResponse.redirect(url);
  response.cookies.delete({ name: STATE_COOKIE, path: "/api/integrations/gmail" });
  return response;
}

export async function GET(request: Request) {
  const access = await getGmailAccess();
  if (!access.allowed) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const origin = getRequestOrigin(request);
  const url = new URL(request.url);

  if (!isGmailConfigured()) {
    return redirectToSettings(origin, { error: "gmail_not_configured" });
  }
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectToSettings(origin, {
      error: oauthError === "access_denied" ? "gmail_denied" : "gmail_oauth",
    });
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const stored = readStoredState(request);
  if (!code) return redirectToSettings(origin, { error: "gmail_missing_code" });
  if (!state || !stored || !sameValue(state, stored.state)) {
    return redirectToSettings(origin, { error: "gmail_state" });
  }

  try {
    const redirectUri = resolveGmailRedirectUri(origin);
    const tokens = await exchangeGmailCode({
      code,
      codeVerifier: stored.codeVerifier,
      redirectUri,
    });
    await saveGmailTokens(tokens);
    let accountEmail: string | null = null;
    if (tokens.access_token) {
      try {
        accountEmail = await fetchGmailProfileEmail(tokens.access_token);
      } catch {
        accountEmail = null;
      }
    }
    await updateGmailSettings({
      accountEmail,
      lastSyncError: null,
      needsReconnect: false,
    });
    await syncGmailAlerts().catch(() => undefined);
    return redirectToSettings(origin, { success: "gmail_connected" });
  } catch (error) {
    console.error(
      "[gmail] OAuth callback failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return redirectToSettings(origin, { error: "gmail_exchange_failed" });
  }
}
