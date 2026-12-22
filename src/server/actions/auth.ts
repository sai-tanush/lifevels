"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAuthConfigured, verifyPassword } from "@/lib/auth/password";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { safeNextPath } from "@/lib/auth/google-signin";
import { clearSessionCookie, setSessionCookie } from "@/server/auth/session-cookie";
import { AUTH_RATE_LIMITS, hitAuthAttempt } from "@/server/system/auth-attempts";
import { ensureOwner, touchLastLogin } from "@/server/system/users";

type LoginState = { error?: string };

export async function loginAction(_prev: LoginState | undefined, formData: FormData) {
  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const limit = hitAuthAttempt(
    `login:ip:${ip}`,
    AUTH_RATE_LIMITS.loginIp.limit,
    AUTH_RATE_LIMITS.loginIp.windowMs,
  );
  if (!limit.allowed) return { error: AUTH_MESSAGES.rateLimited };

  const password = String(formData.get("password") ?? "");
  if (!isAuthConfigured()) {
    return { error: "Password sign-in is off. Set APP_PASSWORD or APP_PASSWORD_HASH in .env." };
  }
  if (!password) {
    return { error: "Enter your password." };
  }
  if (!verifyPassword(password)) {
    return { error: "That password is not right. Try again." };
  }

  const owner = ensureOwner();
  if (owner.status === "disabled") {
    return { error: "This account is disabled." };
  }
  touchLastLogin(owner.id);
  await setSessionCookie({
    userId: owner.id,
    email: owner.email,
    sessionVersion: owner.sessionVersion,
  });

  const next = formData.get("next");
  redirect(safeNextPath(typeof next === "string" ? next : null));
}

export async function logoutAction() {
  await clearSessionCookie();
  redirect("/login");
}
