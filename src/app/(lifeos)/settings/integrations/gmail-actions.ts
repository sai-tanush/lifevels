"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  deleteGmailIntegration,
  getGmailAccess,
  getGmailSettings,
  isGmailConfigured,
  syncGmailAlerts,
  updateGmailSettings,
} from "@/server/integrations/gmail";
import { normalizeSenderList, resolveAlertSenders } from "@/server/services/alerts/query";

function revalidateGmail() {
  revalidatePath("/settings/integrations");
  revalidatePath("/finance/alerts");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance");
}

export async function checkGmailAlertsAction(): Promise<void> {
  const access = await getGmailAccess();
  if (!access.allowed) redirect("/settings/integrations");
  if (!isGmailConfigured()) redirect("/settings/integrations?error=gmail_not_configured");
  const result = await syncGmailAlerts();
  revalidateGmail();
  if (result.needsReconnect) redirect("/settings/integrations?error=gmail_reconnect");
  if (!result.ok) redirect("/settings/integrations?error=gmail_sync");
  redirect(
    `/settings/integrations?success=gmail_synced&added=${result.added}&unreadable=${result.unreadable}&accepted=${result.accepted}`,
  );
}

export async function disconnectGmailAction(): Promise<void> {
  const access = await getGmailAccess();
  if (!access.allowed) redirect("/settings/integrations");
  await deleteGmailIntegration();
  revalidateGmail();
  redirect("/settings/integrations?success=gmail_disconnected");
}

export async function saveGmailSendersAction(formData: FormData): Promise<void> {
  const access = await getGmailAccess();
  if (!access.allowed) redirect("/settings/integrations");
  const raw = formData
    .getAll("senders")
    .map((value) => String(value))
    .join(",");
  const senders = normalizeSenderList(raw.split(/[,\n\r]+/));
  if (senders.length === 0) {
    redirect("/settings/integrations?error=gmail_senders_empty");
  }
  const current = await getGmailSettings();
  const autoAccept = normalizeSenderList(current.autoAcceptSenders ?? []).filter((sender) =>
    senders.includes(sender),
  );
  await updateGmailSettings({ senders, autoAcceptSenders: autoAccept });
  revalidateGmail();
  redirect("/settings/integrations?success=gmail_senders_saved");
}

export async function saveGmailAutoAcceptAction(formData: FormData): Promise<void> {
  const access = await getGmailAccess();
  if (!access.allowed) redirect("/settings/integrations");
  const current = await getGmailSettings();
  const senders = resolveAlertSenders(current.senders);
  const selected = normalizeSenderList(
    formData.getAll("autoAccept").map((value) => String(value)),
  ).filter((sender) => senders.includes(sender));
  await updateGmailSettings({ autoAcceptSenders: selected });
  revalidateGmail();
  redirect("/settings/integrations?success=gmail_auto_saved");
}
