import { and, asc, eq, gte, lte } from "drizzle-orm";
import { addDays, formatInTimeZone } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import {
  agentActions,
  alertInbox,
  finAccounts,
  finCategories,
  transactions,
  type AlertInboxRow,
  type FinAccount,
  type FinCategory,
} from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { isReadableAlert } from "@/server/services/alerts/inbox";
import { MAX_AGENT_RUPEES } from "./money";
import { ALL_AGENT_SCOPES } from "./registry";
import { executeToolRequest } from "./actions";

export const ALERT_SUGGESTION_REQUEST_TEXT = "Suggested from a bank alert";

/** Alert narration is untrusted text: strip control chars, cap length and neutralise data tags. */
export function sanitizeAlertText(value: string, maxLength = 200): string {
  return value
    .replace(/<\/?data/gi, (match) => match.replace("<", "&lt;"))
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

export type SuggestedEntryInput = {
  tool: "add_expense" | "add_income";
  input: {
    amount: number;
    account: string;
    category: string;
    date: string;
    note?: string;
  };
};

/** Builds the tool input for a clean alert, or null when the alert is not usable. */
export function suggestedEntryFromAlert(
  alert: AlertInboxRow,
  account: Pick<FinAccount, "id" | "name" | "archived"> | null,
  category: Pick<FinCategory, "id" | "name" | "type"> | null,
  timezone: string,
): SuggestedEntryInput | null {
  if (!isReadableAlert(alert) || !alert.accountId || !alert.type) return null;
  if (!account || account.archived) return null;
  if (!category || category.type !== alert.type) return null;
  if (alert.amountPaise == null || alert.amountPaise <= 0) return null;
  if (alert.amountPaise > MAX_AGENT_RUPEES * 100) return null;
  const date = alert.txnDate || formatInTimeZone(alert.receivedAt, timezone);
  const note = sanitizeAlertText(alert.narration);
  const amount = alert.amountPaise / 100;
  return {
    tool: alert.type === "expense" ? "add_expense" : "add_income",
    input: {
      amount,
      account: account.name,
      category: category.name,
      date,
      ...(note ? { note } : {}),
    },
  };
}

/** Same account + amount with a date within one day of the alert's transaction date. */
export async function hasDuplicateTransaction(alert: AlertInboxRow): Promise<boolean> {
  if (!alert.accountId || alert.amountPaise == null) return false;
  const date = alert.txnDate;
  if (!date) return false;
  const db = await getDb();
  const rows = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, alert.accountId),
        eq(transactions.amountPaise, alert.amountPaise),
        gte(transactions.date, addDays(date, -1)),
        lte(transactions.date, addDays(date, 1)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export type SyncAlertSuggestionsResult = {
  created: number;
  duplicates: number;
  skipped: number;
  existing: number;
};

/**
 * Turns pending bank alerts that parse cleanly with an account match into
 * money proposals (`source: "api"`, always asks first). Safe to call often.
 */
export async function syncAlertSuggestions(
  options: { now?: Date } = {},
): Promise<SyncAlertSuggestionsResult> {
  const now = options.now ?? new Date();
  const db = await getDb();
  const [rows, accounts, categories, existingRows, { timezone }] = await Promise.all([
    db
      .select()
      .from(alertInbox)
      .where(eq(alertInbox.status, "pending"))
      .orderBy(asc(alertInbox.receivedAt), asc(alertInbox.createdAt))
      .limit(100),
    db.select().from(finAccounts),
    db.select().from(finCategories),
    db.select({ alertId: agentActions.alertId }).from(agentActions),
    getAppSettings(),
  ]);
  const existingAlertIds = new Set(
    existingRows.map((row) => row.alertId).filter((id): id is string => Boolean(id)),
  );
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  const result: SyncAlertSuggestionsResult = {
    created: 0,
    duplicates: 0,
    skipped: 0,
    existing: 0,
  };

  for (const row of rows) {
    if (existingAlertIds.has(row.id)) {
      result.existing += 1;
      continue;
    }
    if (!isReadableAlert(row) || !row.accountId) {
      result.skipped += 1;
      continue;
    }
    const account = accountById.get(row.accountId) ?? null;
    const category =
      (row.categoryId ? categoryById.get(row.categoryId) ?? null : null) ??
      categories.find((item) => item.type === row.type && item.name === "Other") ??
      categories.find((item) => item.type === row.type) ??
      null;
    const suggestion = suggestedEntryFromAlert(row, account, category, timezone);
    if (!suggestion) {
      result.skipped += 1;
      continue;
    }
    if (await hasDuplicateTransaction(row)) {
      result.duplicates += 1;
      continue;
    }
    try {
      const outcome = await executeToolRequest({
        toolName: suggestion.tool,
        rawInput: suggestion.input,
        scopes: ALL_AGENT_SCOPES,
        source: "api",
        requestText: ALERT_SUGGESTION_REQUEST_TEXT,
        tokenId: null,
        alertId: row.id,
        autoApply: false,
        now,
      });
      if (outcome.kind === "proposed") result.created += 1;
      else if (outcome.kind === "duplicate") result.duplicates += 1;
      else result.skipped += 1;
    } catch {
      result.skipped += 1;
    }
  }
  return result;
}
