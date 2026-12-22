"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { resolveAppUrl } from "@/lib/auth/google-signin";
import { requestOriginFromHeaders } from "@/lib/auth/http";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { UnauthorizedError } from "@/server/db/context";
import {
  changePasswordWithCurrent,
  setPasswordWithoutCurrent,
} from "@/server/auth/account-flows";
import { setSessionCookie } from "@/server/auth/session-cookie";
import { getCurrentUser, type CurrentUser } from "@/server/system/current-user";
import { bumpSessionVersion } from "@/server/system/users";

export type PasswordActionState = { error?: string; ok?: boolean };

async function currentUserOrRedirect(): Promise<CurrentUser> {
  let user: CurrentUser | null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/api/auth/session-expired");
    throw error;
  }
  if (!user) redirect("/api/auth/session-expired");
  return user;
}

async function appUrlFromRequest(): Promise<string> {
  const headerList = await headers();
  return resolveAppUrl(requestOriginFromHeaders(headerList));
}

const changePasswordSchema = z.object({
  currentPassword: z.string().max(1024),
  newPassword: z.string().max(1024),
  confirmPassword: z.string().max(1024),
});

export async function changePasswordAction(
  _prev: PasswordActionState | undefined,
  formData: FormData,
): Promise<PasswordActionState> {
  const user = await currentUserOrRedirect();
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword") ?? "",
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) return { error: AUTH_MESSAGES.passwordMismatch };
  const result = await changePasswordWithCurrent({
    userId: user.id,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    confirmPassword: parsed.data.confirmPassword,
    appUrl: await appUrlFromRequest(),
  });
  if (!result.ok) return { error: result.error };
  await setSessionCookie({
    userId: user.id,
    email: user.email,
    sessionVersion: result.sessionVersion,
  });
  redirect("/settings/account?updated=change");
}

const setPasswordSchema = z.object({
  newPassword: z.string().max(1024),
  confirmPassword: z.string().max(1024),
});

export async function setPasswordAction(
  _prev: PasswordActionState | undefined,
  formData: FormData,
): Promise<PasswordActionState> {
  const user = await currentUserOrRedirect();
  const parsed = setPasswordSchema.safeParse({
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) return { error: AUTH_MESSAGES.passwordMismatch };
  const result = await setPasswordWithoutCurrent({
    userId: user.id,
    newPassword: parsed.data.newPassword,
    confirmPassword: parsed.data.confirmPassword,
    appUrl: await appUrlFromRequest(),
  });
  if (!result.ok) return { error: result.error };
  await setSessionCookie({
    userId: user.id,
    email: user.email,
    sessionVersion: result.sessionVersion,
  });
  redirect("/settings/account?updated=set");
}

export async function signOutEverywhereAction(): Promise<PasswordActionState> {
  const user = await currentUserOrRedirect();
  const sessionVersion = bumpSessionVersion(user.id);
  if (sessionVersion === null) redirect("/api/auth/session-expired");
  await setSessionCookie({
    userId: user.id,
    email: user.email,
    sessionVersion,
  });
  redirect("/settings/account?signed_out=1");
}
