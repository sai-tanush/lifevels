"use server";

import { redirect } from "next/navigation";
import { clearSessionCookie } from "@/server/auth/session-cookie";
import { queueAuthEmail, formatAuthTimestamp } from "@/server/auth/email-notify";
import { verifyDeleteAccountConfirmation } from "@/server/auth/account-flows";
import { getAppSettings } from "@/server/settings";
import { getCurrentUser } from "@/server/system/current-user";
import { scheduleUserDeletion } from "@/server/system/users";

export type DeleteAccountState = { error?: string };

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

  await queueAuthEmail({
    to: user.email,
    template: "account_deletion_scheduled",
    variables: {
      name: displayName,
      deletionAt: formatAuthTimestamp(result.scheduledFor, timeZone),
    },
    userId: user.id,
  });
  await clearSessionCookie();
  redirect("/login?deletion=scheduled");
}
