"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  getGmailAccess,
  getGmailSettings,
  isGmailConfigured,
  syncGmailAlerts,
  updateGmailSettings,
} from "@/server/integrations/gmail";
import { normalizeSenderList, resolveAlertSenders } from "@/server/services/alerts/query";
import {
  acceptAlert,
  acceptAllPendingAlerts,
  alertUpdateSchema,
  AlertActionError,
  applyRuleToPendingAlerts,
  ignoreAlert,
  updateAlert,
} from "@/server/services/alerts/inbox";
import { createCategorizeRule } from "@/server/services/ingest/rules";
import { categorizeRuleInputSchema } from "@/server/services/ingest/schema";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export type AlertActionResult =
  | { ok: true; message: string; accepted?: number; skipped?: number }
  | { ok: false; error: string };

function revalidateAlerts() {
  for (const route of [
    "/finance/alerts",
    "/finance/transactions",
    "/finance",
    "/finance/accounts",
    "/finance/spending",
    "/finance/budgets",
    "/finance/categories",
    "/finance/import",
    "/settings/integrations",
    "/dashboard",
    "/analytics",
  ]) {
    revalidatePath(route);
  }
  revalidatePath("/finance", "layout");
}

async function allowed(): Promise<boolean> {
  const access = await getGmailAccess();
  return access.allowed;
}

export async function acceptAlertAction(
  id: string,
  values?: unknown,
): Promise<AlertActionResult> {
  if (!id || !(await allowed())) return { ok: false, error: "Gmail alerts are not available." };
  let overrides: z.infer<typeof alertUpdateSchema> | undefined;
  if (values != null) {
    const parsed = alertUpdateSchema.safeParse(values);
    if (!parsed.success) {
      return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the values and try again." }) };
    }
    overrides = parsed.data;
  }
  try {
    const result = await acceptAlert(id, overrides);
    revalidateAlerts();
    return {
      ok: true,
      message: result.kind === "transfer" ? "Transfer added." : "Transaction added.",
    };
  } catch (error) {
    if (error instanceof AlertActionError) return { ok: false, error: error.message };
    return { ok: false, error: "Could not accept that alert." };
  }
}

export async function ignoreAlertAction(id: string): Promise<AlertActionResult> {
  if (!id || !(await allowed())) return { ok: false, error: "Gmail alerts are not available." };
  try {
    await ignoreAlert(id);
    revalidateAlerts();
    return { ok: true, message: "Alert ignored." };
  } catch (error) {
    if (error instanceof AlertActionError) return { ok: false, error: error.message };
    return { ok: false, error: "Could not ignore that alert." };
  }
}

export async function updateAlertAction(id: string, values: unknown): Promise<AlertActionResult> {
  if (!id || !(await allowed())) return { ok: false, error: "Gmail alerts are not available." };
  const parsed = alertUpdateSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the values and try again." }) };
  }
  try {
    await updateAlert(id, parsed.data);
    revalidateAlerts();
    return { ok: true, message: "Changes saved." };
  } catch (error) {
    if (error instanceof AlertActionError) return { ok: false, error: error.message };
    return { ok: false, error: "Could not save that alert." };
  }
}

export async function acceptAllAlertsAction(): Promise<AlertActionResult> {
  if (!(await allowed())) return { ok: false, error: "Gmail alerts are not available." };
  try {
    const result = await acceptAllPendingAlerts();
    revalidateAlerts();
    const parts = [`Accepted ${result.accepted} alert${result.accepted === 1 ? "" : "s"}`];
    if (result.skipped > 0) {
      parts.push(`${result.skipped} need an account or couldn't be read`);
    }
    return {
      ok: true,
      message: `${parts.join(". ")}.`,
      accepted: result.accepted,
      skipped: result.skipped,
    };
  } catch {
    return { ok: false, error: "Could not accept the alerts." };
  }
}

export async function createAlertRuleAction(values: {
  alertId: string;
  pattern: string;
  match: "contains" | "starts_with";
  categoryId: string;
}): Promise<AlertActionResult> {
  if (!(await allowed())) return { ok: false, error: "Gmail alerts are not available." };
  const parsed = categorizeRuleInputSchema.safeParse({
    pattern: values.pattern,
    match: values.match,
    categoryId: values.categoryId,
  });
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the rule and try again." }) };
  }
  try {
    await createCategorizeRule(parsed.data);
    if (values.alertId) {
      await updateAlert(values.alertId, { categoryId: parsed.data.categoryId }).catch(() => undefined);
    }
    const updated = await applyRuleToPendingAlerts(parsed.data);
    revalidateAlerts();
    return {
      ok: true,
      message:
        updated > 0
          ? "Rule saved. Matching alerts now use that category."
          : "Rule saved.",
    };
  } catch (error) {
    if (error instanceof Error && /category/i.test(error.message)) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Could not save that rule." };
  }
}

export async function saveAutoAcceptAction(formData: FormData): Promise<void> {
  if (!(await allowed())) return;
  const current = await getGmailSettings();
  const senders = resolveAlertSenders(current.senders);
  const selected = normalizeSenderList(
    formData.getAll("autoAccept").map((value) => String(value)),
  ).filter((sender) => senders.includes(sender));
  await updateGmailSettings({ autoAcceptSenders: selected });
  revalidateAlerts();
}

export async function checkGmailNowAction(): Promise<void> {
  if (!(await allowed())) redirect("/finance/transactions");
  if (!isGmailConfigured()) redirect("/finance/alerts?error=gmail_not_configured");
  const result = await syncGmailAlerts();
  revalidateAlerts();
  if (result.needsReconnect) redirect("/finance/alerts?error=gmail_reconnect");
  if (!result.ok) redirect("/finance/alerts?error=gmail_sync");
  redirect(
    `/finance/alerts?synced=1&added=${result.added}&unreadable=${result.unreadable}&accepted=${result.accepted}`,
  );
}
