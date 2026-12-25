/**
 * Google sign-in for the owner. Uses the same OAuth client as Google Calendar
 * but only asks for basic identity (openid, email, profile). Only addresses
 * listed in ALLOWED_EMAILS may sign in; with an empty list nobody can.
 */

import { AUTH_MESSAGES } from "./messages";

export const GOOGLE_SIGNIN_SCOPES = ["openid", "email", "profile"];
export const GOOGLE_SIGNIN_CALLBACK_PATH = "/api/auth/google/callback";
export const GOOGLE_SIGNIN_STATE_COOKIE = "g_signin";

export type GoogleSignInError =
  | "not_configured"
  | "state_mismatch"
  | "denied"
  | "not_allowed"
  | "unverified"
  | "deletion_due"
  | "session_expired"
  | "failed";

export const GOOGLE_SIGNIN_ERROR_MESSAGES: Record<GoogleSignInError, string> = {
  not_configured: "Google sign-in isn't set up on this server yet.",
  state_mismatch: "That sign-in link expired. Try again.",
  denied: "Google sign-in was cancelled.",
  not_allowed: "That Google account doesn't have access to this Lifevels.",
  unverified: "That Google account's email isn't verified.",
  deletion_due: AUTH_MESSAGES.accountDeletionDue,
  session_expired: "Your session ended. Sign in again.",
  failed: "Google sign-in didn't work. Try again.",
};

export function parseAllowedEmails(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(/[,\s]+/)
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.includes("@")),
  );
}

export function isEmailAllowed(email: string | null | undefined, raw = process.env.ALLOWED_EMAILS) {
  if (!email) return false;
  return parseAllowedEmails(raw).has(email.trim().toLowerCase());
}

export type SignupMode = "allowlist" | "open";

export function resolveSignupMode(raw = process.env.SIGNUP_MODE): SignupMode {
  return raw?.trim().toLowerCase() === "open" ? "open" : "allowlist";
}

export function isGoogleSignInConfigured(): boolean {
  const allowed = parseAllowedEmails(process.env.ALLOWED_EMAILS).size > 0;
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
    process.env.GOOGLE_CLIENT_SECRET?.trim() &&
    (allowed || resolveSignupMode() === "open"),
  );
}

/** Public base URL: APP_URL when set (recommended in production), else the request origin. */
export function resolveAppUrl(requestOrigin: string): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return configured || requestOrigin;
}

export function signInRedirectUri(requestOrigin: string): string {
  return `${resolveAppUrl(requestOrigin)}${GOOGLE_SIGNIN_CALLBACK_PATH}`;
}

/** Same-origin path to return to after sign-in; anything else goes to the dashboard. */
export function safeNextPath(value: string | null | undefined): string {
  const next = value ?? "";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/dashboard";
  if (next.startsWith("/login") || next.startsWith("/api/auth")) return "/dashboard";
  return next;
}

export function signInErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  return (
    GOOGLE_SIGNIN_ERROR_MESSAGES[code as GoogleSignInError] ?? GOOGLE_SIGNIN_ERROR_MESSAGES.failed
  );
}
