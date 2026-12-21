"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { closeUserDb } from "@/server/db/context";
import { getCurrentUser } from "@/server/system/current-user";
import { deleteUserAccount } from "@/server/system/users";

export type DeleteAccountState = { error?: string };

export async function deleteAccountAction(
  _prev: DeleteAccountState | undefined,
  formData: FormData,
): Promise<DeleteAccountState> {
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/session-expired");

  const typed = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!typed) return { error: `Type your email to confirm.` };
  if (typed !== user.email.toLowerCase()) {
    return { error: "That email doesn't match your account." };
  }

  closeUserDb(user.id);
  const result = deleteUserAccount(user.id);
  if (!result.ok) {
    if (result.reason === "owner_has_other_users") {
      return {
        error: "You're the owner. Delete the other accounts before deleting your own.",
      };
    }
    redirect("/api/auth/session-expired");
  }

  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  redirect("/login?deleted=1");
}
