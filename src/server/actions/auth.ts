"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAuthConfigured, verifyPassword } from "@/lib/auth/password";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/google-signin";
import { ensureOwner, touchLastLogin } from "@/server/system/users";

type LoginState = { error?: string };

async function isSecureRequest(): Promise<boolean> {
  if (process.env.COOKIE_SECURE === "true") return true;
  const headerList = await headers();
  const proto = headerList.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto === "https";
}

export async function loginAction(_prev: LoginState | undefined, formData: FormData) {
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
  const token = await createSessionToken({ userId: owner.id, email: owner.email });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: await isSecureRequest(),
  });

  const next = formData.get("next");
  redirect(safeNextPath(typeof next === "string" ? next : null));
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  redirect("/login");
}
