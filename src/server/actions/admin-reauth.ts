"use server";

import { headers } from "next/headers";
import { verifyPassword } from "@/lib/auth/password";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { recordAdminAudit } from "@/server/admin/audit";
import { AdminNotFoundError, assertSuperAdminAction } from "@/server/admin/guard";
import { setRecentAuthCookie } from "@/server/admin/recent-auth";
import { hasPasswordCredential, verifyUserPassword } from "@/server/system/credentials";
import {
  AUTH_RATE_LIMITS,
  peekAuthAttempt,
  reserveAuthAttempt,
} from "@/server/system/auth-attempts";

export type ReauthActionState = { error?: string; ok?: boolean };

/** Confirms the owner's password and stores the 10-minute recent-auth cookie. */
export async function reauthAction(
  _prev: ReauthActionState | undefined,
  formData: FormData,
): Promise<ReauthActionState> {
  let admin;
  try {
    admin = await assertSuperAdminAction();
  } catch (error) {
    if (error instanceof AdminNotFoundError) return { error: "Not found." };
    throw error;
  }
  const limitKey = `admin:reauth:${admin.id}`;
  const currentLimit = peekAuthAttempt(
    limitKey,
    AUTH_RATE_LIMITS.adminReauth.limit,
    AUTH_RATE_LIMITS.adminReauth.windowMs,
  );
  if (!currentLimit.allowed) return { error: AUTH_MESSAGES.rateLimited };

  const password = String(formData.get("password") ?? "");
  if (!password) return { error: "Enter your password." };
  const reservation = reserveAuthAttempt(
    limitKey,
    AUTH_RATE_LIMITS.adminReauth.limit,
    AUTH_RATE_LIMITS.adminReauth.windowMs,
  );
  if (!reservation.allowed) return { error: AUTH_MESSAGES.rateLimited };
  let matches = false;
  try {
    matches = hasPasswordCredential(admin.id)
      ? await verifyUserPassword(admin.id, password)
      : verifyPassword(password);
  } catch (error) {
    reservation.release();
    throw error;
  }
  if (!matches) return { error: "That password is not right." };
  reservation.release();

  const stored = await setRecentAuthCookie(admin.id);
  if (!stored) return { error: "Couldn't confirm your session. Try again." };

  const headerList = await headers();
  recordAdminAudit({
    actorId: admin.id,
    action: "admin.reauth",
    targetType: "user",
    targetId: admin.id,
    detail: { method: "password" },
    ip: clientIpFromHeaders(headerList),
  });
  return { ok: true };
}
