"use server";

import { headers } from "next/headers";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { recordAdminAudit } from "@/server/admin/audit";
import { AdminNotFoundError, assertSuperAdminAction } from "@/server/admin/guard";
import { setRecentAuthCookie } from "@/server/admin/recent-auth";
import { hasPasswordCredential, verifyUserPassword } from "@/server/system/credentials";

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
  if (!hasPasswordCredential(admin.id)) {
    return { error: "Use Google to confirm it's you." };
  }
  const password = String(formData.get("password") ?? "");
  if (!password) return { error: "Enter your password." };
  const matches = await verifyUserPassword(admin.id, password);
  if (!matches) return { error: "That password is not right." };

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
