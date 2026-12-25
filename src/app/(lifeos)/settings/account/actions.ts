"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveAppUrl } from "@/lib/auth/google-signin";
import { requestOriginFromHeaders } from "@/lib/auth/http";
import { clearSessionCookie } from "@/server/auth/session-cookie";
import { queueAuthEmail, formatAuthTimestamp, trimAppUrl } from "@/server/auth/email-notify";
import { verifyDeleteAccountConfirmation } from "@/server/auth/account-flows";
import { getAppSettings } from "@/server/settings";
import { getCurrentUser } from "@/server/system/current-user";
import { scheduleUserDeletion } from "@/server/system/users";

export type DeleteAccountState = { error?: string };

async function appUrlFromRequest(): Promise<string> {
  try {
    const headerList = await headers();
    return resolveAppUrl(requestOriginFromHeaders(headerList));
  } catch {
    return process.env.APP_URL?.trim() || "http://localhost:3000";
  }
}

export async function deleteAccountAction(
  _prev: DeleteAccountState | undefined,
  formData: FormData,
): Promise<DeleteAccountState> {
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/session-expired");

  const confirmation = await verifyDeleteAccountConfirmation({
    userId: user.id,
    email: user.email,
    typedEmail: String(formData.get("email") ?? ""),
    password: String(formData.get("currentPassword") ?? ""),
    typedDelete: String(formData.get("confirmDelete") ?? ""),
  });
  if (!confirmation.ok) return { error: confirmation.error };

  const timeZone = await getAppSettings()
    .then((settings) => settings.timezone)
    .catch(() => "Asia/Kolkata");
  const displayName = user.name?.trim() || user.email;
  const result = scheduleUserDeletion(user.id);
  if (!result.ok) {
    if (result.reason === "owner_has_other_users") {
      return {
        error: "You're the owner. Delete the other accounts before deleting your own.",
      };
    }
    redirect("/api/auth/session-expired");
  }

  if (!result.alreadyScheduled) {
    await queueAuthEmail({
      to: user.email,
      template: "account_deletion_scheduled",
      variables: {
        name: displayName,
        deletionAt: formatAuthTimestamp(result.scheduledFor, timeZone),
        loginUrl: `${trimAppUrl(await appUrlFromRequest())}/login`,
      },
      userId: user.id,
    });
  }
  await clearSessionCookie();
  redirect("/login?deletion=scheduled");
}
