"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAuthConfigured, verifyPassword } from "@/lib/auth/password";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { safeNextPath } from "@/lib/auth/google-signin";
import { clearSessionCookie, setSessionCookie } from "@/server/auth/session-cookie";
import { recordLoginEvent } from "@/server/admin/login-events";
import { setRecentAuthCookie } from "@/server/admin/recent-auth";
import { AUTH_RATE_LIMITS, hitAuthAttempt } from "@/server/system/auth-attempts";
import type { LoginReason } from "@/server/system/schema";
import { configuredOwnerEmail, ensureOwner, touchLastLogin } from "@/server/system/users";

type LoginState = { error?: string };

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

  const password = String(formData.get("password") ?? "");
  if (!isAuthConfigured()) {
    log({ email: configuredOwnerEmail(), success: false, reason: "failed" });
    return { error: "Password sign-in is off. Set APP_PASSWORD or APP_PASSWORD_HASH in .env." };
  }
  if (!password) {
    log({ email: configuredOwnerEmail(), success: false, reason: "wrong_password" });
    return { error: "Enter your password." };
  }
  if (!verifyPassword(password)) {
    log({ email: configuredOwnerEmail(), success: false, reason: "wrong_password" });
    return { error: "That password is not right. Try again." };
  }

  const owner = ensureOwner();
  if (owner.status === "disabled") {
    log({ userId: owner.id, email: owner.email, success: false, reason: "disabled" });
    return { error: "This account is disabled." };
  }
  log({ userId: owner.id, email: owner.email, success: true, reason: "ok" });
  touchLastLogin(owner.id);
  await setSessionCookie({
    userId: owner.id,
    email: owner.email,
    sessionVersion: owner.sessionVersion,
  });
  await setRecentAuthCookie(owner.id);

  const next = formData.get("next");
  redirect(safeNextPath(typeof next === "string" ? next : null));
}

export async function logoutAction() {
  await clearSessionCookie();
  redirect("/login");
}
