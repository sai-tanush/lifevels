import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/context";
import {
  alertInbox,
  categorizeRules,
  finAccounts,
  finCategories,
  type AlertInboxRow,
  type AlertStatus,
  type FinAccount,
  type FinType,
} from "@/server/db/schema";
import { formatInTimeZone } from "@/lib/dates";
import { MAX_AMOUNT_PAISE } from "@/lib/money";
import { getAppSettings } from "@/server/settings";
import { createTransfer, listAccounts } from "@/server/services/accounts";
import {
  buildCategorizeRules,
  categorize,
  type CategorizeRule,
} from "@/server/services/ingest/categorize";
import { extractMerchant, extractVpa } from "@/server/services/ingest/normalize";
import { createTransaction } from "@/server/services/finance";
import { detectTransfer, type TransferDetection } from "@/server/services/ingest/transfers";
import { findAccountByLast4 } from "./mapping";
import type { ParsedAlert } from "./types";

export class AlertActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AlertActionError";
  }
}

export type AlertContext = {
  accounts: FinAccount[];
  categories: Array<{ id: string; name: string; type: FinType }>;
  rules: CategorizeRule[];
};

export async function loadAlertContext(): Promise<AlertContext> {
  const db = await getDb();
  const [accounts, categories, userRules] = await Promise.all([
    listAccounts(),
    db
      .select({ id: finCategories.id, name: finCategories.name, type: finCategories.type })
      .from(finCategories),
    db.select().from(categorizeRules),
  ]);
  return {
    accounts,
    categories,
    rules: buildCategorizeRules(categories, userRules),
  };
}

export type PreparedAlertRow = {
  messageId: string;
  receivedAt: Date;
  txnDate: string | null;
  bank: string | null;
  sender: string;
  accountId: string | null;
  amountPaise: number | null;
  type: FinType | null;
  narration: string;
  reference: string | null;
  categoryId: string | null;
};

export function prepareAlertRow(input: {
  messageId: string;
  receivedAt: Date;
  sender: string;
  subject: string;
  parsed: ParsedAlert | null;
  context: AlertContext;
}): PreparedAlertRow {
  if (!input.parsed) {
    return {
      messageId: input.messageId,
      receivedAt: input.receivedAt,
      txnDate: null,
      bank: null,
      sender: input.sender,
      accountId: null,
      amountPaise: null,
      type: null,
      narration: (input.subject.trim() || "(No subject)").slice(0, 500),
      reference: null,
      categoryId: null,
    };
  }
  const { txn, bank } = input.parsed;
  const account = findAccountByLast4(input.context.accounts, txn.accountHint);
  return {
    messageId: input.messageId,
    receivedAt: input.receivedAt,
    txnDate: txn.date,
    bank,
    sender: input.sender,
    accountId: account?.id ?? null,
    amountPaise: txn.amountPaise,
    type: txn.type,
    narration: txn.narration.slice(0, 500),
    reference: txn.reference?.slice(0, 160) ?? null,
    categoryId: categorize(txn.narration, input.context.rules),
  };
}

export async function insertAlertRow(
  row: PreparedAlertRow,
): Promise<{ inserted: boolean; id: string | null }> {
  const db = await getDb();
  const [created] = await db
    .insert(alertInbox)
    .values({ ...row, status: "pending" })
    .onConflictDoNothing()
    .returning({ id: alertInbox.id });
  return { inserted: Boolean(created), id: created?.id ?? null };
}

export function isReadableAlert(row: Pick<AlertInboxRow, "amountPaise" | "type">): boolean {
  return row.amountPaise != null && row.type != null && row.amountPaise > 0;
}

export function suggestRulePattern(narration: string): string {
  return (
    extractMerchant(narration)?.trim() ||
    extractVpa(narration)?.trim() ||
    narration.trim().slice(0, 60)
  );
}

export type AlertTransfer = TransferDetection & { otherAccountName: string | null };

export type AlertListItem = {
  id: string;
  messageId: string;
  receivedAt: string;
  txnDate: string | null;
  bank: string | null;
  sender: string;
  accountId: string | null;
  amountPaise: number | null;
  type: FinType | null;
  narration: string;
  reference: string | null;
  categoryId: string | null;
  status: AlertStatus;
  transactionId: string | null;
  readable: boolean;
  transfer: AlertTransfer | null;
  rulePattern: string;
};

export function describeAlert(
  row: AlertInboxRow,
  context: AlertContext,
): AlertListItem {
  const readable = isReadableAlert(row);
  let transfer: AlertTransfer | null = null;
  if (readable && row.accountId && row.type && row.amountPaise != null) {
    const detected = detectTransfer(
      { narration: row.narration, type: row.type, amountPaise: row.amountPaise },
      {
        accountId: row.accountId,
        accounts: context.accounts.map((account) => ({
          id: account.id,
          name: account.name,
          type: account.type,
          last4: account.last4,
          archived: account.archived,
        })),
      },
    );
    if (detected.candidate) {
      const other = detected.otherAccountId
        ? context.accounts.find((account) => account.id === detected.otherAccountId) ?? null
        : null;
      transfer = { ...detected, otherAccountName: other?.name ?? null };
    }
  }
  return {
    id: row.id,
    messageId: row.messageId,
    receivedAt: row.receivedAt.toISOString(),
    txnDate: row.txnDate,
    bank: row.bank,
    sender: row.sender,
    accountId: row.accountId,
    amountPaise: row.amountPaise,
    type: row.type,
    narration: row.narration,
    reference: row.reference,
    categoryId: row.categoryId ?? (readable ? categorize(row.narration, context.rules) : null),
    status: row.status,
    transactionId: row.transactionId,
    readable,
    transfer,
    rulePattern: suggestRulePattern(row.narration),
  };
}

export async function listPendingAlerts(): Promise<AlertListItem[]> {
  const db = await getDb();
  const [rows, context] = await Promise.all([
    db
      .select()
      .from(alertInbox)
      .where(eq(alertInbox.status, "pending"))
      .orderBy(desc(alertInbox.receivedAt), desc(alertInbox.createdAt)),
    loadAlertContext(),
  ]);
  return rows.map((row) => describeAlert(row, context));
}

export async function countPendingAlerts(): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ value: sql<number>`count(*)` })
    .from(alertInbox)
    .where(eq(alertInbox.status, "pending"));
  return Number(row?.value ?? 0);
}

export type AlertUpdateInput = {
  accountId?: string | null;
  categoryId?: string | null;
  txnDate?: string;
  amountPaise?: number;
  type?: FinType;
  narration?: string;
};

export async function updateAlert(id: string, input: AlertUpdateInput): Promise<void> {
  const db = await getDb();
  const [row] = await db.select().from(alertInbox).where(eq(alertInbox.id, id)).limit(1);
  if (!row) throw new AlertActionError("That alert no longer exists.");
  if (row.status !== "pending") throw new AlertActionError("That alert was already handled.");
  const patch: Partial<typeof alertInbox.$inferInsert> = {};
  if (input.accountId !== undefined) {
    if (input.accountId) {
      const [account] = await db
        .select({ id: finAccounts.id })
        .from(finAccounts)
        .where(eq(finAccounts.id, input.accountId))
        .limit(1);
      if (!account) throw new AlertActionError("That account no longer exists.");
    }
    patch.accountId = input.accountId;
  }
  if (input.categoryId !== undefined) {
    if (input.categoryId) {
      const [category] = await db
        .select({ id: finCategories.id })
        .from(finCategories)
        .where(eq(finCategories.id, input.categoryId))
        .limit(1);
      if (!category) throw new AlertActionError("That category no longer exists.");
    }
    patch.categoryId = input.categoryId;
  }
  if (input.txnDate !== undefined) patch.txnDate = input.txnDate;
  if (input.amountPaise !== undefined) patch.amountPaise = input.amountPaise;
  if (input.type !== undefined) patch.type = input.type;
  if (input.narration !== undefined) patch.narration = input.narration.slice(0, 500);
  if (Object.keys(patch).length === 0) return;
  await db.update(alertInbox).set(patch).where(eq(alertInbox.id, id));
}

export type AcceptAlertOverrides = AlertUpdateInput & {
  mode?: "transaction" | "transfer";
  otherAccountId?: string | null;
};

export async function acceptAlert(
  id: string,
  overrides: AcceptAlertOverrides = {},
): Promise<{ kind: "transaction" | "transfer"; id: string }> {
  const db = await getDb();
  const [alert] = await db.select().from(alertInbox).where(eq(alertInbox.id, id)).limit(1);
  if (!alert) throw new AlertActionError("That alert no longer exists.");
  if (alert.status !== "pending") throw new AlertActionError("That alert was already handled.");
  const amountPaise = overrides.amountPaise ?? alert.amountPaise;
  const type = overrides.type ?? alert.type;
  if (amountPaise == null || amountPaise <= 0 || !type) {
    throw new AlertActionError("This alert couldn't be read. Ignore it instead.");
  }
  const accountId = overrides.accountId !== undefined ? overrides.accountId : alert.accountId;
  if (!accountId) throw new AlertActionError("Choose an account first.");
  const [account] = await db
    .select()
    .from(finAccounts)
    .where(eq(finAccounts.id, accountId))
    .limit(1);
  if (!account) throw new AlertActionError("That account no longer exists.");

  const narration = (overrides.narration ?? alert.narration).trim().slice(0, 500) || "Bank alert";
  const categoryId =
    overrides.categoryId !== undefined ? overrides.categoryId : alert.categoryId;
  let txnDate = overrides.txnDate ?? alert.txnDate;
  if (!txnDate) {
    const { timezone } = await getAppSettings();
    txnDate = formatInTimeZone(alert.receivedAt, timezone);
  }

  const accounts = await listAccounts();
  const detected = detectTransfer(
    { narration, type, amountPaise },
    {
      accountId,
      accounts: accounts.map((item) => ({
        id: item.id,
        name: item.name,
        type: item.type,
        last4: item.last4,
        archived: item.archived,
      })),
    },
  );
  const requestedOther = overrides.otherAccountId?.trim() || null;
  const otherAccountId =
    overrides.mode === "transaction"
      ? null
      : requestedOther ?? (overrides.mode === "transfer" || detected.candidate ? detected.otherAccountId : null);
  const asTransfer = Boolean(
    overrides.mode === "transfer" || (overrides.mode !== "transaction" && otherAccountId && otherAccountId !== accountId),
  );

  if (asTransfer) {
    const otherAccount = otherAccountId
      ? accounts.find((item) => item.id === otherAccountId)
      : null;
    if (!otherAccount || otherAccount.id === accountId) {
      throw new AlertActionError("Choose the other account for this transfer.");
    }
    const fromAccountId = type === "expense" ? accountId : otherAccount.id;
    const toAccountId = type === "expense" ? otherAccount.id : accountId;
    let transferId: string;
    try {
      const transfer = await createTransfer({
        date: txnDate,
        amountPaise,
        fromAccountId,
        fromPocketId: null,
        fromHoldingId: null,
        toAccountId,
        toPocketId: null,
        toHoldingId: null,
        note: narration.slice(0, 200),
      });
      transferId = transfer.id;
    } catch (error) {
      throw new AlertActionError(
        error instanceof Error ? error.message : "Could not save that transfer.",
      );
    }
    await db
      .update(alertInbox)
      .set({
        status: "accepted",
        transactionId: transferId,
        accountId,
        categoryId: null,
        txnDate,
        amountPaise,
        type,
        narration,
      })
      .where(eq(alertInbox.id, id));
    return { kind: "transfer", id: transferId };
  }

  let transactionId: string;
  try {
    const transaction = await createTransaction({
      date: txnDate,
      amountPaise,
      type,
      categoryId,
      account: account.name,
      accountId,
      pocketId: null,
      note: narration.slice(0, 200),
    });
    transactionId = transaction.id;
  } catch (error) {
    throw new AlertActionError(
      error instanceof Error ? error.message : "Could not save that transaction.",
    );
  }
  await db
    .update(alertInbox)
    .set({
      status: "accepted",
      transactionId,
      accountId,
      categoryId,
      txnDate,
      amountPaise,
      type,
      narration,
    })
    .where(eq(alertInbox.id, id));
  return { kind: "transaction", id: transactionId };
}

export async function ignoreAlert(id: string): Promise<void> {
  const db = await getDb();
  const [row] = await db.select().from(alertInbox).where(eq(alertInbox.id, id)).limit(1);
  if (!row) throw new AlertActionError("That alert no longer exists.");
  if (row.status !== "pending") throw new AlertActionError("That alert was already handled.");
  await db.update(alertInbox).set({ status: "ignored" }).where(eq(alertInbox.id, id));
}

export async function acceptAllPendingAlerts(): Promise<{
  accepted: number;
  skipped: number;
}> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(alertInbox)
    .where(eq(alertInbox.status, "pending"))
    .orderBy(asc(alertInbox.receivedAt), asc(alertInbox.createdAt));
  let accepted = 0;
  let skipped = 0;
  for (const row of rows) {
    if (!isReadableAlert(row) || !row.accountId) {
      skipped += 1;
      continue;
    }
    try {
      await acceptAlert(row.id);
      accepted += 1;
    } catch {
      skipped += 1;
    }
  }
  return { accepted, skipped };
}

/** Applies a newly saved categorise rule to matching pending alerts. */
export async function applyRuleToPendingAlerts(input: {
  pattern: string;
  match: "contains" | "starts_with";
  categoryId: string;
}): Promise<number> {
  const db = await getDb();
  const rule: CategorizeRule = {
    pattern: input.pattern,
    match: input.match,
    categoryId: input.categoryId,
    priority: 100,
    wordBoundary: false,
  };
  const rows = await db
    .select()
    .from(alertInbox)
    .where(and(eq(alertInbox.status, "pending"), isReadableSql()));
  let updated = 0;
  for (const row of rows) {
    if (categorize(row.narration, [rule]) !== input.categoryId) continue;
    await db
      .update(alertInbox)
      .set({ categoryId: input.categoryId })
      .where(eq(alertInbox.id, row.id));
    updated += 1;
  }
  return updated;
}

function isReadableSql() {
  return sql`${alertInbox.amountPaise} is not null and ${alertInbox.type} is not null`;
}

export const alertUpdateSchema = z.object({
  accountId: z.string().trim().max(80).nullish().transform((v) => (v ? v : null)),
  categoryId: z.string().trim().max(80).nullish().transform((v) => (v ? v : null)),
  txnDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
    .optional(),
  amountPaise: z
    .number()
    .int()
    .positive("Amount must be more than zero.")
    .max(MAX_AMOUNT_PAISE, "That amount is too large.")
    .optional(),
  type: z.enum(["income", "expense"]).optional(),
  narration: z.string().trim().min(1).max(500).optional(),
  mode: z.enum(["transaction", "transfer"]).optional(),
  otherAccountId: z.string().trim().max(80).nullish().transform((v) => (v ? v : null)),
});
