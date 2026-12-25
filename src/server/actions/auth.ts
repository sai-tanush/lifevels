"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAuthConfigured, verifyPassword } from "@/lib/auth/password";
import { withDeletionCancelledNotice } from "@/lib/auth/deletion-notice";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { safeNextPath } from "@/lib/auth/google-signin";
import { clearSessionCookie, setSessionCookie } from "@/server/auth/session-cookie";
import { recordLoginEvent } from "@/server/admin/login-events";
import { setRecentAuthCookie } from "@/server/admin/recent-auth";
import {
  AUTH_RATE_LIMITS,
  hitAuthAttempt,
  peekAuthAttempt,
  reserveAuthAttempt,
} from "@/server/system/auth-attempts";
import type { LoginReason } from "@/server/system/schema";
import {
  cancelScheduledDeletionOnSignIn,
  configuredOwnerEmail,
  ensureOwner,
  isDeletionDue,
  touchLastLogin,
} from "@/server/system/users";

type LoginState = { error?: string };

const OWNER_PASSWORD_GLOBAL_KEY = "login:owner:global";

function ownerPasswordRateLimited(retryAfterMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
  return `Too many tries. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

export async function loginAction(_prev: LoginState | undefined, formData: FormData) {
  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const userAgent = headerList.get("user-agent");
  const log = (input: {
    email?: string | null;
    userId?: string | null;
    success: boolean;
    reason: LoginReason;
  }) => recordLoginEvent({ ...input, method: "owner_password", ip, userAgent });
  const limit = hitAuthAttempt(
    `login:ip:${ip}`,
    AUTH_RATE_LIMITS.loginIp.limit,
    AUTH_RATE_LIMITS.loginIp.windowMs,
  );
  if (!limit.allowed) {
    log({ email: configuredOwnerEmail(), success: false, reason: "rate_limited" });
    return { error: AUTH_MESSAGES.rateLimited };
  }
  const globalLimit = peekAuthAttempt(
    OWNER_PASSWORD_GLOBAL_KEY,
    AUTH_RATE_LIMITS.loginOwner.limit,
    AUTH_RATE_LIMITS.loginOwner.windowMs,
  );
  if (!globalLimit.allowed) {
    log({ email: configuredOwnerEmail(), success: false, reason: "rate_limited" });
    return { error: ownerPasswordRateLimited(globalLimit.retryAfterMs) };
  }

  const password = String(formData.get("password") ?? "");
  if (!isAuthConfigured()) {
    log({ email: configuredOwnerEmail(), success: false, reason: "failed" });
    return { error: "Password sign-in is off. Set APP_PASSWORD or APP_PASSWORD_HASH in .env." };
  }
  if (!password) {
    log({ email: configuredOwnerEmail(), success: false, reason: "wrong_password" });
    return { error: "Enter your password." };
  }
  const reservation = reserveAuthAttempt(
    OWNER_PASSWORD_GLOBAL_KEY,
    AUTH_RATE_LIMITS.loginOwner.limit,
    AUTH_RATE_LIMITS.loginOwner.windowMs,
  );
  if (!reservation.allowed) {
    log({ email: configuredOwnerEmail(), success: false, reason: "rate_limited" });
    return { error: ownerPasswordRateLimited(reservation.retryAfterMs) };
  }
  let matches = false;
  try {
    matches = verifyPassword(password);
  } catch (error) {
    reservation.release();
    throw error;
  }
  if (!matches) {
    log({ email: configuredOwnerEmail(), success: false, reason: "wrong_password" });
    return { error: "That password is not right. Try again." };
  }
  reservation.release();

  const owner = ensureOwner();
  if (owner.status === "disabled") {
    log({ userId: owner.id, email: owner.email, success: false, reason: "disabled" });
    return { error: "This account is disabled." };
  }
  if (isDeletionDue(owner)) {
    log({ userId: owner.id, email: owner.email, success: false, reason: "deletion_due" });
    return { error: AUTH_MESSAGES.accountDeletionDue };
  }
  const cancellation = cancelScheduledDeletionOnSignIn(owner);
  const signedInOwner = cancellation.user;
  log({ userId: signedInOwner.id, email: signedInOwner.email, success: true, reason: "ok" });
  touchLastLogin(signedInOwner.id);
  await setSessionCookie({
    userId: signedInOwner.id,
    email: signedInOwner.email,
    sessionVersion: signedInOwner.sessionVersion,
  });
  await setRecentAuthCookie(signedInOwner.id);

  const next = formData.get("next");
  const destination = safeNextPath(typeof next === "string" ? next : null);
  redirect(cancellation.cancelled ? withDeletionCancelledNotice(destination) : destination);
}

export async function logoutAction() {
  await clearSessionCookie();
  redirect("/login");
}
