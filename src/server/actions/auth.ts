"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAuthConfigured, verifyPassword } from "@/lib/auth/password";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth/session";

type LoginState = { error?: string };

async function isSecureRequest(): Promise<boolean> {
  if (process.env.COOKIE_SECURE === "true") return true;
  const headerList = await headers();
  const proto = headerList.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto === "https";
}

function safeNextPath(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  if (!next.startsWith("/") || next.startsWith("//")) return "/dashboard";
  if (next.startsWith("/login")) return "/dashboard";
  return next;
}

export async function loginAction(_prev: LoginState | undefined, formData: FormData) {
  const password = String(formData.get("password") ?? "");
  if (!isAuthConfigured()) {
    return { error: "Login is not configured. Set APP_PASSWORD or APP_PASSWORD_HASH in .env." };
  }
  if (!password) {
    return { error: "Enter your password." };
  }
  if (!verifyPassword(password)) {
    return { error: "That password is not right. Try again." };
  }

  const token = await createSessionToken();
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: await isSecureRequest(),
  });

  redirect(safeNextPath(formData.get("next")));
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  redirect("/login");
}
