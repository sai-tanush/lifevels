import crypto from "node:crypto";
import { google } from "googleapis";
import { NextResponse, type NextRequest } from "next/server";
import {
  GOOGLE_SIGNIN_STATE_COOKIE,
  isGoogleSignInConfigured,
  resolveAppUrl,
  safeAdminNextPath,
  safeNextPath,
  signInRedirectUri,
  type GoogleSignInError,
} from "@/lib/auth/google-signin";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth/session";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { getAdminUser } from "@/server/admin/guard";
import { recordAdminAudit } from "@/server/admin/audit";
import { recordLoginEvent } from "@/server/admin/login-events";
import { recentAuthCookieBase, signRecentAuthToken } from "@/server/admin/recent-auth";
import { getRequestOrigin, isSecureRequest } from "@/server/integrations/google/request";
import type { LoginReason } from "@/server/system/schema";
import { upsertUserOnSignIn } from "@/server/system/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type StoredState = { state: string; codeVerifier: string; next: string; reauth: boolean };

function readStoredState(request: NextRequest): StoredState | null {
  const raw = request.cookies.get(GOOGLE_SIGNIN_STATE_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    if (typeof parsed.state !== "string" || typeof parsed.codeVerifier !== "string") return null;
    return {
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      next: typeof parsed.next === "string" ? parsed.next : "",
      reauth: parsed.reauth === true,
    };
  } catch {
    return null;
  }
}

function sameValue(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export async function GET(request: NextRequest) {
  const origin = getRequestOrigin(request);
  const appUrl = resolveAppUrl(origin);
  const params = new URL(request.url).searchParams;
  const stored = readStoredState(request);
  const reauthFlow = stored?.reauth === true;
  const ip = clientIpFromHeaders(request.headers);
  const userAgent = request.headers.get("user-agent");
  const log = (input: {
    email?: string | null;
    userId?: string | null;
    success: boolean;
    reason: LoginReason;
  }) => recordLoginEvent({ ...input, method: "google", ip, userAgent });

  const fail = (error: GoogleSignInError, email?: string | null, reasonOverride?: LoginReason) => {
    const reason: LoginReason =
      reasonOverride ??
      (error === "unverified" ? "unverified" : error === "not_allowed" ? "not_allowed" : "failed");
    log({ email: email ?? null, success: false, reason });
    const destination = reauthFlow
      ? new URL(safeAdminNextPath(stored?.next), appUrl)
      : new URL("/login", appUrl);
    destination.searchParams.set(reauthFlow ? "reauth_error" : "error", error);
    const response = NextResponse.redirect(destination);
    response.cookies.delete({ name: GOOGLE_SIGNIN_STATE_COOKIE, path: "/api/auth/google" });
    return response;
  };

  if (!isGoogleSignInConfigured()) return fail("not_configured");
  if (params.get("error")) return fail("denied");
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !stored || !sameValue(state, stored.state)) return fail("state_mismatch");

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const client = new google.auth.OAuth2(
    clientId,
    process.env.GOOGLE_CLIENT_SECRET?.trim(),
    signInRedirectUri(origin),
  );

  let email: string | undefined;
  let name: string | null = null;
  let image: string | null = null;
  let emailVerified = false;
  try {
    const { tokens } = await client.getToken({ code, codeVerifier: stored.codeVerifier });
    if (!tokens.id_token) return fail("failed");
    const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
    const payload = ticket.getPayload();
    email = payload?.email?.toLowerCase();
    emailVerified = payload?.email_verified === true;
    name = payload?.name?.trim() || null;
    image = payload?.picture ?? null;
  } catch (error) {
    console.error("[auth] Google sign-in failed:", error instanceof Error ? error.message : error);
    return fail("failed");
  }

  if (!email) return fail("failed");
  if (!emailVerified) return fail("unverified", email);

  const reauthAdmin = reauthFlow ? await getAdminUser() : null;
  if (
    reauthFlow &&
    (!reauthAdmin ||
      reauthAdmin.role !== "owner" ||
      email !== reauthAdmin.email.toLowerCase())
  ) {
    return fail("reauth_mismatch", email, "failed");
  }

  const result = upsertUserOnSignIn({ email, name, image });
  if (!result.ok) {
    console.warn(`[auth] Google sign-in refused for ${email} (${result.reason}).`);
    const reason =
      result.reason === "disabled"
        ? "disabled"
        : result.reason === "deletion_due"
          ? "deletion_due"
          : "not_allowed";
    return fail(result.reason === "deletion_due" ? "deletion_due" : "not_allowed", email, reason);
  }
  if (
    reauthFlow &&
    (!reauthAdmin ||
      result.user.id !== reauthAdmin.id ||
      result.user.role !== "owner" ||
      result.user.email.toLowerCase() !== reauthAdmin.email.toLowerCase())
  ) {
    return fail("reauth_mismatch", email, "failed");
  }
  log({ userId: result.user.id, email: result.user.email, success: true, reason: "ok" });

  const token = await createSessionToken({
    userId: result.user.id,
    email: result.user.email,
    sessionVersion: result.user.sessionVersion,
  });
  const secure = process.env.COOKIE_SECURE === "true" || isSecureRequest(request);
  const destination = new URL(
    reauthFlow ? safeAdminNextPath(stored.next) : safeNextPath(stored.next),
    appUrl,
  );
  if (result.deletionCancelled) destination.searchParams.set("deletion", "cancelled");
  const response = NextResponse.redirect(destination);
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure,
  });
  if (result.user.role === "owner") {
    const reauth = await signRecentAuthToken(result.user.id);
    if (reauth) {
      response.cookies.set({ ...recentAuthCookieBase(secure), value: reauth });
      if (reauthFlow) {
        recordAdminAudit({
          actorId: result.user.id,
          action: "admin.reauth",
          targetType: "user",
          targetId: result.user.id,
          detail: { method: "google" },
          ip,
        });
      }
    }
  }
  response.cookies.delete({ name: GOOGLE_SIGNIN_STATE_COOKIE, path: "/api/auth/google" });
  return response;
}
