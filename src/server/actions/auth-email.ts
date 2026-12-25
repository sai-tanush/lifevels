"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { resolveAppUrl, safeNextPath } from "@/lib/auth/google-signin";
import { withDeletionCancelledNotice } from "@/lib/auth/deletion-notice";
import { clientIpFromHeaders, requestOriginFromHeaders } from "@/lib/auth/http";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isEmailConfigured } from "@/server/email";
import {
  authenticateWithPassword,
  requestPasswordReset,
  resetPasswordWithToken,
  resendVerification,
  signUpWithPassword,
  verifyEmailWithToken,
} from "@/server/auth/account-flows";
import { setSessionCookie } from "@/server/auth/session-cookie";
import { recordLoginEvent } from "@/server/admin/login-events";
import { setRecentAuthCookie } from "@/server/admin/recent-auth";
import { AUTH_RATE_LIMITS, hitAuthAttempt } from "@/server/system/auth-attempts";
import type { LoginReason } from "@/server/system/schema";
import { normalizeUserEmail, touchLastLogin } from "@/server/system/users";

export type AuthActionState = { error?: string; ok?: boolean };

async function requestContext(): Promise<{ ip: string; appUrl: string; userAgent: string | null }> {
  const headerList = await headers();
  return {
    ip: clientIpFromHeaders(headerList),
    appUrl: resolveAppUrl(requestOriginFromHeaders(headerList)),
    userAgent: headerList.get("user-agent"),
  };
}

const signupSchema = z.object({
  name: z.string().max(120).optional(),
  email: z.string().max(254),
  password: z.string().max(1024),
});

export async function signupAction(
  _prev: AuthActionState | undefined,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isEmailConfigured()) return { error: AUTH_MESSAGES.emailNotConfigured };
  const { ip, appUrl } = await requestContext();
  const limit = hitAuthAttempt(
    `signup:ip:${ip}`,
    AUTH_RATE_LIMITS.signupIp.limit,
    AUTH_RATE_LIMITS.signupIp.windowMs,
  );
  if (!limit.allowed) return { error: AUTH_MESSAGES.rateLimited };

  const parsed = signupSchema.safeParse({
    name: formData.get("name") ?? undefined,
    email: formData.get("email") ?? "",
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) return { error: AUTH_MESSAGES.emailInvalid };

  const result = await signUpWithPassword({
    name: parsed.data.name,
    email: parsed.data.email,
    password: parsed.data.password,
    appUrl,
  });
  if (!result.ok) return { error: result.error };
  return { ok: true };
}

const resendSchema = z.object({ email: z.string().max(254) });

export async function resendVerificationAction(
  _prev: AuthActionState | undefined,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isEmailConfigured()) return { error: AUTH_MESSAGES.emailNotConfigured };
  const parsed = resendSchema.safeParse({ email: formData.get("email") ?? "" });
  if (!parsed.success) return { error: AUTH_MESSAGES.emailInvalid };
  const email = normalizeUserEmail(parsed.data.email);
  if (!email) return { error: AUTH_MESSAGES.emailRequired };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: AUTH_MESSAGES.emailInvalid };
  }

  const { appUrl } = await requestContext();
  const limit = hitAuthAttempt(
    `resend:email:${email}`,
    AUTH_RATE_LIMITS.resendEmail.limit,
    AUTH_RATE_LIMITS.resendEmail.windowMs,
  );
  if (!limit.allowed) return { error: AUTH_MESSAGES.rateLimited };

  await resendVerification({ email, appUrl });
  return { ok: true };
}

const verifySchema = z.object({ token: z.string().max(512) });

export async function verifyEmailAction(
  _prev: AuthActionState | undefined,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isEmailConfigured()) return { error: AUTH_MESSAGES.emailNotConfigured };
  const parsed = verifySchema.safeParse({ token: formData.get("token") ?? "" });
  const token = parsed.success ? parsed.data.token.trim() : "";
  if (!token) return { error: AUTH_MESSAGES.linkInvalid };
  const { appUrl } = await requestContext();
  const result = await verifyEmailWithToken({ token, appUrl });
  if (!result.ok) return { error: result.error };
  redirect("/login?verified=1");
}

const forgotSchema = z.object({ email: z.string().max(254) });

export async function requestPasswordResetAction(
  _prev: AuthActionState | undefined,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isEmailConfigured()) return { error: AUTH_MESSAGES.emailNotConfigured };
  const parsed = forgotSchema.safeParse({ email: formData.get("email") ?? "" });
  if (!parsed.success) return { error: AUTH_MESSAGES.emailInvalid };
  const email = normalizeUserEmail(parsed.data.email);
  if (!email) return { error: AUTH_MESSAGES.emailRequired };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: AUTH_MESSAGES.emailInvalid };
  }

  const { ip, appUrl } = await requestContext();
  const emailLimit = hitAuthAttempt(
    `forgot:email:${email}`,
    AUTH_RATE_LIMITS.forgotEmail.limit,
    AUTH_RATE_LIMITS.forgotEmail.windowMs,
  );
  const ipLimit = hitAuthAttempt(
    `forgot:ip:${ip}`,
    AUTH_RATE_LIMITS.forgotIp.limit,
    AUTH_RATE_LIMITS.forgotIp.windowMs,
  );
  if (!emailLimit.allowed || !ipLimit.allowed) {
    return { error: AUTH_MESSAGES.rateLimited };
  }

  await requestPasswordReset({ email, appUrl });
  return { ok: true };
}

const resetSchema = z.object({
  token: z.string().max(512),
  password: z.string().max(1024),
  confirmPassword: z.string().max(1024),
});

export async function resetPasswordAction(
  _prev: AuthActionState | undefined,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isEmailConfigured()) return { error: AUTH_MESSAGES.emailNotConfigured };
  const parsed = resetSchema.safeParse({
    token: formData.get("token") ?? "",
    password: formData.get("password") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) return { error: AUTH_MESSAGES.linkInvalid };
  const token = parsed.data.token.trim();
  if (!token) return { error: AUTH_MESSAGES.linkInvalid };
  const { appUrl } = await requestContext();
  const result = await resetPasswordWithToken({
    token,
    password: parsed.data.password,
    confirmPassword: parsed.data.confirmPassword,
    appUrl,
  });
  if (!result.ok) return { error: result.error };
  redirect("/login?reset=1");
}

const loginSchema = z.object({
  email: z.string().max(254),
  password: z.string().max(1024),
  next: z.string().max(2048).optional(),
});

export async function loginEmailAction(
  _prev: AuthActionState | undefined,
  formData: FormData,
): Promise<AuthActionState> {
  const { ip, userAgent } = await requestContext();
  const rawEmail = String(formData.get("email") ?? "");
  const normalized = normalizeUserEmail(rawEmail).slice(0, 254);
  const log = (input: {
    email?: string | null;
    userId?: string | null;
    success: boolean;
    reason: LoginReason;
  }) => recordLoginEvent({ ...input, method: "password", ip, userAgent });
  const emailLimit = hitAuthAttempt(
    `login:email:${normalized || "(empty)"}`,
    AUTH_RATE_LIMITS.loginEmail.limit,
    AUTH_RATE_LIMITS.loginEmail.windowMs,
  );
  const ipLimit = hitAuthAttempt(
    `login:ip:${ip}`,
    AUTH_RATE_LIMITS.loginIp.limit,
    AUTH_RATE_LIMITS.loginIp.windowMs,
  );
  if (!emailLimit.allowed || !ipLimit.allowed) {
    log({ email: normalized, success: false, reason: "rate_limited" });
    return { error: AUTH_MESSAGES.rateLimited };
  }

  const parsed = loginSchema.safeParse({
    email: rawEmail,
    password: formData.get("password") ?? "",
    next: typeof formData.get("next") === "string" ? (formData.get("next") as string) : "",
  });
  if (!parsed.success) {
    log({ email: normalized, success: false, reason: "wrong_password" });
    return { error: AUTH_MESSAGES.invalidCredentials };
  }

  const result = await authenticateWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (!result.ok) {
    log({ email: normalized, success: false, reason: result.reason });
    return { error: result.error };
  }

  log({ userId: result.user.id, email: result.user.email, success: true, reason: "ok" });
  touchLastLogin(result.user.id);
  await setSessionCookie({
    userId: result.user.id,
    email: result.user.email,
    sessionVersion: result.user.sessionVersion,
  });
  if (result.user.role === "owner") {
    await setRecentAuthCookie(result.user.id);
  }
  const destination = safeNextPath(parsed.data.next);
  redirect(result.deletionCancelled ? withDeletionCancelledNotice(destination) : destination);
}
