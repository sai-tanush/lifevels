import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  finAccounts,
  finPockets,
  finTransfers,
  invHoldings,
  recurringTransactions,
  transactions,
  type FinAccount,
  type FinAccountType,
  type FinPocket,
  type FinTransfer,
  type PocketOwnership,
} from "@/server/db/schema";
import { todayISO, type ISODate } from "@/lib/dates";
import {
  LedgerError,
  validateTransferShape,
  computeAccountBalances,
  type AccountBalance,
  type AccountFlow,
  type TransferInput,
} from "@/lib/ledger";
import { getAppSettings } from "@/server/settings";
import type { AreaColor } from "@/lib/area-colors";

export {
  LedgerError,
  type AccountBalance,
  type PocketBalance,
  type TransferInput,
} from "@/lib/ledger";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type AccountInput = {
  name: string;
  type: FinAccountType;
  institution: string | null;
  last4?: string | null;
  openingBalancePaise: number;
  openingDate: ISODate;
  color: AreaColor;
  note: string | null;
};

export type PocketInput = {
  accountId: string;
  name: string;
  ownership: PocketOwnership;
  openingPaise: number;
  note: string | null;
};

export type TransferFilters = {
  accountId?: string;
  holdingId?: string;
  from?: ISODate;
  to?: ISODate;
  limit?: number;
};

async function todayInAppTz(): Promise<ISODate> {
  const { timezone } = await getAppSettings();
  return todayISO(timezone);
}

/* -------------------------------------------------------------------------- */
/* Reads                                                                      */
/* -------------------------------------------------------------------------- */

export async function listAccounts(
  options: { includeArchived?: boolean } = {},
): Promise<FinAccount[]> {
  const db = await getDb();
  return db
    .select()
    .from(finAccounts)
    .where(options.includeArchived ? undefined : eq(finAccounts.archived, false))
    .orderBy(asc(finAccounts.archived), asc(finAccounts.sortOrder), asc(finAccounts.name));
}

export async function getAccount(id: string): Promise<FinAccount | null> {
  const db = await getDb();
  const [row] = await db.select().from(finAccounts).where(eq(finAccounts.id, id)).limit(1);
  return row ?? null;
}

export async function listPockets(
  options: { accountId?: string; includeArchived?: boolean } = {},
): Promise<FinPocket[]> {
  const db = await getDb();
  const conditions = [];
  if (options.accountId) conditions.push(eq(finPockets.accountId, options.accountId));
  if (!options.includeArchived) conditions.push(eq(finPockets.archived, false));
  return db
    .select()
    .from(finPockets)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(finPockets.sortOrder), asc(finPockets.name));
}

/**
 * Signed flows for every account up to `asOf`. Activity dated before an
 * account's opening date is already part of its opening balance.
 */
async function loadAccountFlows(asOf: ISODate): Promise<AccountFlow[]> {
  const db = await getDb();
  const txRows = await db
    .select({
      accountId: transactions.accountId,
      pocketId: transactions.pocketId,
      type: transactions.type,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
    })
    .from(transactions)
    .innerJoin(finAccounts, eq(transactions.accountId, finAccounts.id))
    .where(and(gte(transactions.date, finAccounts.openingDate), lte(transactions.date, asOf)))
    .groupBy(transactions.accountId, transactions.pocketId, transactions.type);

  const outRows = await db
    .select({
      accountId: finTransfers.fromAccountId,
      pocketId: finTransfers.fromPocketId,
      total: sql<number>`coalesce(sum(${finTransfers.amountPaise}), 0)`,
    })
    .from(finTransfers)
    .innerJoin(finAccounts, eq(finTransfers.fromAccountId, finAccounts.id))
    .where(and(gte(finTransfers.date, finAccounts.openingDate), lte(finTransfers.date, asOf)))
    .groupBy(finTransfers.fromAccountId, finTransfers.fromPocketId);

  const inRows = await db
    .select({
      accountId: finTransfers.toAccountId,
      pocketId: finTransfers.toPocketId,
      total: sql<number>`coalesce(sum(${finTransfers.amountPaise}), 0)`,
    })
    .from(finTransfers)
    .innerJoin(finAccounts, eq(finTransfers.toAccountId, finAccounts.id))
    .where(and(gte(finTransfers.date, finAccounts.openingDate), lte(finTransfers.date, asOf)))
    .groupBy(finTransfers.toAccountId, finTransfers.toPocketId);

  const flows: AccountFlow[] = [];
  for (const row of txRows) {
    if (!row.accountId) continue;
    const amount = Number(row.total ?? 0);
    flows.push({
      accountId: row.accountId,
      pocketId: row.pocketId,
      deltaPaise: row.type === "income" ? amount : -amount,
    });
  }
  for (const row of outRows) {
    if (!row.accountId) continue;
    flows.push({
      accountId: row.accountId,
      pocketId: row.pocketId,
      deltaPaise: -Number(row.total ?? 0),
    });
  }
  for (const row of inRows) {
    if (!row.accountId) continue;
    flows.push({
      accountId: row.accountId,
      pocketId: row.pocketId,
      deltaPaise: Number(row.total ?? 0),
    });
  }
  return flows;
}

/** Balances of every account (archived included when asked) as of a date. */
export async function getAccountBalances(
  options: { asOf?: ISODate; includeArchived?: boolean } = {},
): Promise<AccountBalance[]> {
  const asOf = options.asOf ?? (await todayInAppTz());
  const [accounts, pockets, flows] = await Promise.all([
    listAccounts({ includeArchived: options.includeArchived }),
    listPockets({ includeArchived: true }),
    loadAccountFlows(asOf),
  ]);
  const visible = accounts.filter((a) => a.openingDate <= asOf);
  return computeAccountBalances(visible, pockets, flows).map((row) => ({
    ...row,
    pockets: row.pockets.filter((p) => !p.pocket.archived || p.balancePaise !== 0),
  }));
}

export async function getAccountBalance(
  id: string,
  asOf?: ISODate,
): Promise<AccountBalance | null> {
  const rows = await getAccountBalances({ asOf, includeArchived: true });
  return rows.find((row) => row.account.id === id) ?? null;
}

export async function listTransfers(filters: TransferFilters = {}): Promise<FinTransfer[]> {
  const db = await getDb();
  const conditions = [];
  if (filters.accountId) {
    conditions.push(
      or(
        eq(finTransfers.fromAccountId, filters.accountId),
        eq(finTransfers.toAccountId, filters.accountId),
      ),
    );
  }
  if (filters.holdingId) {
    conditions.push(
      or(
        eq(finTransfers.fromHoldingId, filters.holdingId),
        eq(finTransfers.toHoldingId, filters.holdingId),
      ),
    );
  }
  if (filters.from) conditions.push(gte(finTransfers.date, filters.from));
  if (filters.to) conditions.push(lte(finTransfers.date, filters.to));
  return db
    .select()
    .from(finTransfers)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(finTransfers.date), desc(finTransfers.createdAt))
    .limit(filters.limit ?? 200);
}

/* -------------------------------------------------------------------------- */
/* Writes — accounts                                                          */
/* -------------------------------------------------------------------------- */

export async function createAccount(input: AccountInput): Promise<FinAccount> {
  const db = await getDb();
  const [last] = await db
    .select({ sortOrder: finAccounts.sortOrder })
    .from(finAccounts)
    .orderBy(desc(finAccounts.sortOrder))
    .limit(1);
  const [row] = await db
    .insert(finAccounts)
    .values({
      ...input,
      name: input.name.trim(),
      last4: input.last4 ?? null,
      sortOrder: (last?.sortOrder ?? 0) + 1,
    })
    .returning();
  return row;
}

export async function updateAccount(id: string, input: AccountInput): Promise<FinAccount | null> {
  const db = await getDb();
  const name = input.name.trim();
  const [row] = await db
    .update(finAccounts)
    .set({
      ...input,
      name,
      ...(input.last4 !== undefined ? { last4: input.last4 } : {}),
      updatedAt: new Date(),
    })
    .where(eq(finAccounts.id, id))
    .returning();
  if (row) {
    // Keep the legacy label in step so search and CSV export show the new name.
    await db.update(transactions).set({ account: name }).where(eq(transactions.accountId, id));
    await db
      .update(recurringTransactions)
      .set({ account: name })
      .where(eq(recurringTransactions.accountId, id));
  }
  return row ?? null;
}

export async function setAccountArchived(id: string, archived: boolean): Promise<void> {
  const db = await getDb();
  await db
    .update(finAccounts)
    .set({ archived, updatedAt: new Date() })
    .where(eq(finAccounts.id, id));
}

/**
 * Deletes an account. Its transactions stay (unlinked); its transfers go,
 * which changes the other side's balance, so the UI should prefer archiving.
 */
export async function deleteAccount(id: string): Promise<void> {
  const db = await getDb();
  db.transaction((tx) => {
    const pocketIds = tx
      .select({ id: finPockets.id })
      .from(finPockets)
      .where(eq(finPockets.accountId, id))
      .all()
      .map((p) => p.id);
    tx.update(transactions)
      .set({ accountId: null, pocketId: null })
      .where(eq(transactions.accountId, id))
      .run();
    tx.update(recurringTransactions)
      .set({ accountId: null, pocketId: null })
      .where(eq(recurringTransactions.accountId, id))
      .run();
    if (pocketIds.length > 0) {
      tx.update(transactions)
        .set({ pocketId: null })
        .where(inArray(transactions.pocketId, pocketIds))
        .run();
    }
    tx.delete(finAccounts).where(eq(finAccounts.id, id)).run();
  });
}

/* -------------------------------------------------------------------------- */
/* Writes — pockets                                                           */
/* -------------------------------------------------------------------------- */

export async function createPocket(input: PocketInput): Promise<FinPocket> {
  const db = await getDb();
  const [last] = await db
    .select({ sortOrder: finPockets.sortOrder })
    .from(finPockets)
    .where(eq(finPockets.accountId, input.accountId))
    .orderBy(desc(finPockets.sortOrder))
    .limit(1);
  const [row] = await db
    .insert(finPockets)
    .values({ ...input, name: input.name.trim(), sortOrder: (last?.sortOrder ?? 0) + 1 })
    .returning();
  return row;
}

export async function updatePocket(
  id: string,
  input: Omit<PocketInput, "accountId">,
): Promise<FinPocket | null> {
  const db = await getDb();
  const [row] = await db
    .update(finPockets)
    .set({ ...input, name: input.name.trim(), updatedAt: new Date() })
    .where(eq(finPockets.id, id))
    .returning();
  return row ?? null;
}

export async function setPocketArchived(id: string, archived: boolean): Promise<void> {
  const db = await getDb();
  await db.update(finPockets).set({ archived, updatedAt: new Date() }).where(eq(finPockets.id, id));
}

/** Deletes a pocket; its money falls back into the account's unassigned part. */
export async function deletePocket(id: string): Promise<void> {
  const db = await getDb();
  db.transaction((tx) => {
    tx.update(transactions).set({ pocketId: null }).where(eq(transactions.pocketId, id)).run();
    tx.update(recurringTransactions)
      .set({ pocketId: null })
      .where(eq(recurringTransactions.pocketId, id))
      .run();
    tx.delete(finPockets).where(eq(finPockets.id, id)).run();
  });
}

/* -------------------------------------------------------------------------- */
/* Writes — transfers                                                         */
/* -------------------------------------------------------------------------- */

async function assertTransferRefs(input: TransferInput): Promise<void> {
  const db = await getDb();
  const pocketIds = [input.fromPocketId, input.toPocketId].filter((v): v is string => Boolean(v));
  const pocketRows = pocketIds.length
    ? await db
        .select({ id: finPockets.id, accountId: finPockets.accountId })
        .from(finPockets)
        .where(inArray(finPockets.id, pocketIds))
    : [];
  validateTransferShape(input, new Map(pocketRows.map((p) => [p.id, p.accountId])));

  const accountIds = [input.fromAccountId, input.toAccountId].filter((v): v is string =>
    Boolean(v),
  );
  if (accountIds.length > 0) {
    const found = await db
      .select({ id: finAccounts.id })
      .from(finAccounts)
      .where(inArray(finAccounts.id, accountIds));
    if (new Set(found.map((r) => r.id)).size !== new Set(accountIds).size) {
      throw new LedgerError("That account no longer exists.");
    }
  }
  const holdingIds = [input.fromHoldingId, input.toHoldingId].filter((v): v is string =>
    Boolean(v),
  );
  if (holdingIds.length > 0) {
    const found = await db
      .select({ id: invHoldings.id })
      .from(invHoldings)
      .where(inArray(invHoldings.id, holdingIds));
    if (new Set(found.map((r) => r.id)).size !== new Set(holdingIds).size) {
      throw new LedgerError("That investment no longer exists.");
    }
  }
}

function normalizeTransfer(input: TransferInput): TransferInput {
  return {
    ...input,
    fromPocketId: input.fromAccountId ? input.fromPocketId : null,
    toPocketId: input.toAccountId ? input.toPocketId : null,
    note: input.note?.trim() || null,
  };
}

export async function createTransfer(input: TransferInput): Promise<FinTransfer> {
  const db = await getDb();
  const clean = normalizeTransfer(input);
  await assertTransferRefs(clean);
  const [row] = await db
    .insert(finTransfers)
    .values({ ...clean, createdAt: new Date() })
    .returning();
  return row;
}

export async function updateTransfer(
  id: string,
  input: TransferInput,
): Promise<FinTransfer | null> {
  const db = await getDb();
  const clean = normalizeTransfer(input);
  await assertTransferRefs(clean);
  const [row] = await db
    .update(finTransfers)
    .set({ ...clean, updatedAt: new Date() })
    .where(eq(finTransfers.id, id))
    .returning();
  return row ?? null;
}

export async function deleteTransfer(id: string): Promise<FinTransfer | null> {
  const db = await getDb();
  const [row] = await db.delete(finTransfers).where(eq(finTransfers.id, id)).returning();
  return row ?? null;
}
