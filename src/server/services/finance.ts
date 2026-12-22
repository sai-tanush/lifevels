import { and, asc, desc, eq, gte, like, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  budgets,
  finAccounts,
  finCategories,
  finPockets,
  finTransfers,
  recurringTransactions,
  savingsEntries,
  savingsGoals,
  transactions,
  type FinCategory,
  type FinType,
  type RecurringTransaction,
  type SavingsEntry,
  type SavingsGoal,
  type Transaction,
} from "@/server/db/schema";
import { award } from "@/server/gamification/award";
import {
  addDays,
  addMonthsToMonth,
  daysInMonth,
  monthKeyPeriod,
  todayISO,
  toISOMonth,
  type ISODate,
  type ISOMonth,
  type Period,
} from "@/lib/dates";
import { getAppSettings } from "@/server/settings";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type MonthlyTotal = {
  month: ISOMonth;
  income: number;
  expense: number;
  net: number;
};

export type CategoryBreakdownRow = {
  categoryId: string | null;
  name: string;
  color: string;
  icon: string;
  total: number;
};

export type BudgetStatus = "ok" | "warning" | "over";

export type BudgetVsActualRow = {
  budgetId: string;
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  limitPaise: number;
  spentPaise: number;
  pct: number;
  status: BudgetStatus;
};

export type MonthSummary = {
  month: ISOMonth;
  income: number;
  expense: number;
  net: number;
  txCount: number;
  /** Percentage of income saved; null when there is no income. */
  savingsRate: number | null;
};

export type TransactionFilters = {
  /** Exact date filter (used by today's overview and agent tools). */
  date?: ISODate;
  month?: ISOMonth;
  categoryId?: string;
  type?: FinType;
  search?: string;
  account?: string;
  accountId?: string;
  limit?: number;
  offset?: number;
};

export type TransactionWithCategory = Transaction & {
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
};

export type RecurringWithCategory = RecurringTransaction & {
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
};

export type SavingsGoalProgress = {
  goal: SavingsGoal;
  savedPaise: number;
  remainingPaise: number;
  pct: number;
  /** Amount to put aside each month to hit the deadline; null without a deadline. */
  requiredMonthlyPaise: number | null;
  /** Projected completion date based on the average monthly contribution. */
  projectedDate: ISODate | null;
  entryCount: number;
  lastEntryDate: ISODate | null;
};

export type SavingsCurvePoint = {
  month: ISOMonth;
  /** Contributions made in this month. */
  contributedPaise: number;
  /** Cumulative savings up to the end of this month. */
  totalPaise: number;
};

export type FinanceOverview = {
  month: ISOMonth;
  summary: MonthSummary;
  previous: MonthSummary;
  monthlyTotals: MonthlyTotal[];
  categoryBreakdown: CategoryBreakdownRow[];
  budgetHealth: BudgetVsActualRow[];
  recentTransactions: TransactionWithCategory[];
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

async function todayInAppTz(): Promise<ISODate> {
  const { timezone } = await getAppSettings();
  return todayISO(timezone);
}

export function budgetStatus(pct: number): BudgetStatus {
  if (pct > 100) return "over";
  if (pct >= 80) return "warning";
  return "ok";
}

function monthsBetween(startMonth: ISOMonth, endMonth: ISOMonth): number {
  const [sy, sm] = startMonth.split("-").map(Number);
  const [ey, em] = endMonth.split("-").map(Number);
  return (ey - sy) * 12 + (em - sm);
}

function monthKeysInRange(range: Period): ISOMonth[] {
  const startMonth = toISOMonth(range.start);
  const endMonth = toISOMonth(range.end);
  const span = monthsBetween(startMonth, endMonth);
  if (span < 0) return [];
  const capped = Math.min(span, 120);
  const keys: ISOMonth[] = [];
  for (let i = 0; i <= capped; i += 1) keys.push(addMonthsToMonth(startMonth, i));
  return keys;
}

/* -------------------------------------------------------------------------- */
/* Reads — categories                                                         */
/* -------------------------------------------------------------------------- */

export async function listCategories(type?: FinType): Promise<FinCategory[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(finCategories)
    .where(type ? eq(finCategories.type, type) : undefined)
    .orderBy(asc(finCategories.type), asc(finCategories.sortOrder), asc(finCategories.name));
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Reads — transactions                                                       */
/* -------------------------------------------------------------------------- */

function transactionFilters(filters: TransactionFilters) {
  const conditions = [];
  if (filters.date) conditions.push(eq(transactions.date, filters.date));
  if (filters.month) {
    const { start, end } = monthKeyPeriod(filters.month);
    conditions.push(gte(transactions.date, start), lte(transactions.date, end));
  }
  if (filters.categoryId) conditions.push(eq(transactions.categoryId, filters.categoryId));
  if (filters.type) conditions.push(eq(transactions.type, filters.type));
  if (filters.account) conditions.push(eq(transactions.account, filters.account));
  if (filters.accountId) conditions.push(eq(transactions.accountId, filters.accountId));
  if (filters.search) {
    const needle = `%${filters.search.trim()}%`;
    conditions.push(or(like(transactions.note, needle), like(transactions.account, needle)));
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function listTransactions(
  filters: TransactionFilters = {},
): Promise<TransactionWithCategory[]> {
  const db = await getDb();
  const where = transactionFilters(filters);
  const rows = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      amountPaise: transactions.amountPaise,
      type: transactions.type,
      categoryId: transactions.categoryId,
      account: transactions.account,
      accountId: transactions.accountId,
      pocketId: transactions.pocketId,
      note: transactions.note,
      recurringId: transactions.recurringId,
      importKey: transactions.importKey,
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
      categoryName: finCategories.name,
      categoryColor: finCategories.color,
      categoryIcon: finCategories.icon,
    })
    .from(transactions)
    .leftJoin(finCategories, eq(transactions.categoryId, finCategories.id))
    .where(where)
    .orderBy(desc(transactions.date), desc(transactions.createdAt))
    .limit(filters.limit ?? 200)
    .offset(filters.offset ?? 0);
  return rows;
}

export async function getTransaction(id: string): Promise<TransactionWithCategory | null> {
  const db = await getDb();
  const [row] = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      amountPaise: transactions.amountPaise,
      type: transactions.type,
      categoryId: transactions.categoryId,
      account: transactions.account,
      accountId: transactions.accountId,
      pocketId: transactions.pocketId,
      note: transactions.note,
      recurringId: transactions.recurringId,
      importKey: transactions.importKey,
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
      categoryName: finCategories.name,
      categoryColor: finCategories.color,
      categoryIcon: finCategories.icon,
    })
    .from(transactions)
    .leftJoin(finCategories, eq(transactions.categoryId, finCategories.id))
    .where(eq(transactions.id, id))
    .limit(1);
  return row ?? null;
}

export type TransactionInput = {
  date: ISODate;
  amountPaise: number;
  type: FinType;
  categoryId: string | null;
  /** Legacy label; replaced by the linked account's name when accountId is set. */
  account: string | null;
  accountId?: string | null;
  pocketId?: string | null;
  note: string | null;
};

/** Resolves account/pocket links and keeps the legacy label in sync with them. */
async function resolveAccountFields(input: {
  account: string | null;
  accountId?: string | null;
  pocketId?: string | null;
}): Promise<{ account: string | null; accountId: string | null; pocketId: string | null }> {
  const db = await getDb();
  const accountId = input.accountId ?? null;
  if (!accountId) return { account: input.account, accountId: null, pocketId: null };
  const [row] = await db
    .select({ name: finAccounts.name })
    .from(finAccounts)
    .where(eq(finAccounts.id, accountId))
    .limit(1);
  if (!row) return { account: input.account, accountId: null, pocketId: null };
  let pocketId = input.pocketId ?? null;
  if (pocketId) {
    // A part only counts when it belongs to the chosen account.
    const [pocket] = await db
      .select({ accountId: finPockets.accountId })
      .from(finPockets)
      .where(eq(finPockets.id, pocketId))
      .limit(1);
    if (pocket?.accountId !== accountId) pocketId = null;
  }
  return { account: row.name, accountId, pocketId };
}

/* -------------------------------------------------------------------------- */
/* Writes — transactions                                                      */
/* -------------------------------------------------------------------------- */

export async function createTransaction(input: TransactionInput): Promise<Transaction> {
  const db = await getDb();
  const links = await resolveAccountFields(input);
  const [row] = await db
    .insert(transactions)
    .values({
      date: input.date,
      amountPaise: input.amountPaise,
      type: input.type,
      categoryId: input.categoryId,
      ...links,
      note: input.note,
    })
    .returning();
  await handleTransactionLogged(input.date);
  return row;
}

export async function updateTransaction(
  id: string,
  input: TransactionInput,
): Promise<Transaction | null> {
  const db = await getDb();
  const links = await resolveAccountFields(input);
  const [row] = await db
    .update(transactions)
    .set({
      date: input.date,
      amountPaise: input.amountPaise,
      type: input.type,
      categoryId: input.categoryId,
      ...links,
      note: input.note,
      updatedAt: new Date(),
    })
    .where(eq(transactions.id, id))
    .returning();
  return row ?? null;
}

export async function deleteTransaction(id: string): Promise<Transaction | null> {
  const db = await getDb();
  const [row] = await db.delete(transactions).where(eq(transactions.id, id)).returning();
  return row ?? null;
}

export async function restoreTransaction(row: Transaction): Promise<void> {
  const db = await getDb();
  await db
    .insert(transactions)
    .values({
      id: row.id,
      date: row.date,
      amountPaise: row.amountPaise,
      type: row.type,
      categoryId: row.categoryId,
      account: row.account,
      accountId: row.accountId,
      pocketId: row.pocketId,
      note: row.note,
      recurringId: row.recurringId,
      importKey: row.importKey,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })
    .onConflictDoNothing();
}

export async function createManyTransactions(inputs: TransactionInput[]): Promise<number> {
  const db = await getDb();
  if (inputs.length === 0) return 0;
  const accountNames = new Map(
    (await db.select({ id: finAccounts.id, name: finAccounts.name }).from(finAccounts)).map((a) => [
      a.id,
      a.name,
    ]),
  );
  await db.insert(transactions).values(
    inputs.map((input) => {
      const accountId =
        input.accountId && accountNames.has(input.accountId) ? input.accountId : null;
      return {
        date: input.date,
        amountPaise: input.amountPaise,
        type: input.type,
        categoryId: input.categoryId,
        account: accountId ? (accountNames.get(accountId) ?? null) : input.account,
        accountId,
        pocketId: accountId ? (input.pocketId ?? null) : null,
        note: input.note,
      };
    }),
  );
  const dates = [...new Set(inputs.map((input) => input.date))].sort().reverse();
  for (const date of dates.slice(0, 3)) {
    await handleTransactionLogged(date);
  }
  return inputs.length;
}

/* -------------------------------------------------------------------------- */
/* Streak XP                                                                  */
/* -------------------------------------------------------------------------- */

/** Consecutive days with at least one transaction ending on `anchor` (inclusive). */
export async function getTransactionDayStreak(anchor: ISODate): Promise<number> {
  const db = await getDb();
  const since = addDays(anchor, -366);
  const rows = await db
    .selectDistinct({ date: transactions.date })
    .from(transactions)
    .where(and(gte(transactions.date, since), lte(transactions.date, anchor)))
    .orderBy(desc(transactions.date));
  const dates = new Set(rows.map((row) => row.date));
  let streak = 0;
  let cursor = anchor;
  while (dates.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/**
 * Awards finance XP for logging on a day (once per day) and for keeping a
 * multi-day logging streak. Rules live in award(); this only supplies events.
 */
export async function handleTransactionLogged(
  date: ISODate,
): Promise<{ streak: number; awarded: number }> {
  const today = await todayInAppTz();
  const anchor = date > today ? date : today;
  let awarded = 0;
  try {
    const logged = await award({
      module: "finance",
      sourceId: `log:${date}`,
      reason: "transaction.log",
    });
    if (logged.created) awarded += logged.xp;
    const streak = await getTransactionDayStreak(anchor);
    if (streak >= 2) {
      const streakAward = await award({
        module: "finance",
        sourceId: `streak:${anchor}:${streak}`,
        reason: "finance.tx_streak",
      });
      if (streakAward.created) awarded += streakAward.xp;
    }
    return { streak, awarded };
  } catch {
    return { streak: 0, awarded };
  }
}

/* -------------------------------------------------------------------------- */
/* Recurring                                                                  */
/* -------------------------------------------------------------------------- */

export async function listRecurring(): Promise<RecurringWithCategory[]> {
  const db = await getDb();
  return db
    .select({
      id: recurringTransactions.id,
      name: recurringTransactions.name,
      type: recurringTransactions.type,
      amountPaise: recurringTransactions.amountPaise,
      categoryId: recurringTransactions.categoryId,
      frequency: recurringTransactions.frequency,
      dayOfMonth: recurringTransactions.dayOfMonth,
      startDate: recurringTransactions.startDate,
      endDate: recurringTransactions.endDate,
      account: recurringTransactions.account,
      accountId: recurringTransactions.accountId,
      pocketId: recurringTransactions.pocketId,
      holdingId: recurringTransactions.holdingId,
      note: recurringTransactions.note,
      active: recurringTransactions.active,
      lastRunDate: recurringTransactions.lastRunDate,
      createdAt: recurringTransactions.createdAt,
      updatedAt: recurringTransactions.updatedAt,
      categoryName: finCategories.name,
      categoryColor: finCategories.color,
      categoryIcon: finCategories.icon,
    })
    .from(recurringTransactions)
    .leftJoin(finCategories, eq(recurringTransactions.categoryId, finCategories.id))
    .orderBy(desc(recurringTransactions.active), asc(recurringTransactions.name));
}

export type RecurringInput = {
  name: string;
  type: FinType;
  amountPaise: number;
  categoryId: string | null;
  frequency: (typeof recurringTransactions.$inferInsert)["frequency"];
  dayOfMonth: number | null;
  startDate: ISODate;
  endDate: ISODate | null;
  account: string | null;
  accountId?: string | null;
  pocketId?: string | null;
  /** Makes each occurrence a transfer from the account into this investment. */
  holdingId?: string | null;
  note: string | null;
  active: boolean;
};

async function recurringValues(input: RecurringInput) {
  const links = await resolveAccountFields(input);
  return { ...input, ...links, holdingId: input.holdingId ?? null };
}

export async function createRecurring(input: RecurringInput): Promise<RecurringTransaction> {
  const db = await getDb();
  const [row] = await db
    .insert(recurringTransactions)
    .values(await recurringValues(input))
    .returning();
  return row;
}

export async function updateRecurring(
  id: string,
  input: RecurringInput,
): Promise<RecurringTransaction | null> {
  const db = await getDb();
  const [row] = await db
    .update(recurringTransactions)
    .set({ ...(await recurringValues(input)), updatedAt: new Date() })
    .where(eq(recurringTransactions.id, id))
    .returning();
  return row ?? null;
}

export async function deleteRecurring(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(recurringTransactions).where(eq(recurringTransactions.id, id));
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Occurrence dates for a recurring rule between its start and `until` (inclusive). */
export function recurringOccurrences(
  rule: Pick<RecurringTransaction, "frequency" | "dayOfMonth" | "startDate" | "endDate">,
  until: ISODate,
): ISODate[] {
  const start = rule.startDate;
  const end = rule.endDate && rule.endDate < until ? rule.endDate : until;
  if (start > end) return [];
  const out: ISODate[] = [];
  const guardLimit = 4000;

  if (rule.frequency === "daily") {
    let cursor = start;
    while (cursor <= end && out.length < guardLimit) {
      out.push(cursor);
      cursor = addDays(cursor, 1);
    }
    return out;
  }
  if (rule.frequency === "weekly") {
    let cursor = start;
    while (cursor <= end && out.length < guardLimit) {
      out.push(cursor);
      cursor = addDays(cursor, 7);
    }
    return out;
  }
  if (rule.frequency === "yearly") {
    const [, startMonth, startDay] = start.split("-").map(Number);
    let year = Number(start.slice(0, 4));
    const endYear = Number(end.slice(0, 4));
    while (year <= endYear && out.length < guardLimit) {
      const day = Math.min(startDay, daysInMonth(year, startMonth));
      const candidate = `${year}-${pad2(startMonth)}-${pad2(day)}`;
      if (candidate >= start && candidate <= end) out.push(candidate);
      year += 1;
    }
    return out;
  }

  // monthly
  const startYear = Number(start.slice(0, 4));
  const startMonth = Number(start.slice(5, 7));
  const endYear = Number(end.slice(0, 4));
  const endMonth = Number(end.slice(5, 7));
  const wantedDay = rule.dayOfMonth ?? Number(start.slice(8, 10));
  let year = startYear;
  let month = startMonth;
  while ((year < endYear || (year === endYear && month <= endMonth)) && out.length < guardLimit) {
    const day = Math.min(Math.max(1, wantedDay), daysInMonth(year, month));
    const candidate = `${year}-${pad2(month)}-${pad2(day)}`;
    if (candidate >= start && candidate <= end) out.push(candidate);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

/**
 * Creates due recurring transactions up to `today` (defaults to IST today).
 * Idempotent: existing (recurringId, date) rows are never duplicated.
 */
export async function materializeRecurring(
  today?: ISODate,
): Promise<{ created: number; dates: ISODate[] }> {
  const db = await getDb();
  const day = today ?? (await todayInAppTz());
  const activeRules = await db
    .select()
    .from(recurringTransactions)
    .where(and(eq(recurringTransactions.active, true), lte(recurringTransactions.startDate, day)));

  let created = 0;
  const createdDates: ISODate[] = [];

  for (const rule of activeRules) {
    const occurrences = recurringOccurrences(rule, day).filter(
      (date) => !rule.lastRunDate || date > rule.lastRunDate,
    );
    if (occurrences.length === 0) continue;

    if (rule.holdingId) {
      // Investment rules (SIPs) move money into the holding; they are not spending.
      const existingTransfers = await db
        .select({ date: finTransfers.date })
        .from(finTransfers)
        .where(eq(finTransfers.recurringId, rule.id));
      const done = new Set(existingTransfers.map((row) => row.date));
      const due = occurrences.filter((date) => !done.has(date));
      if (due.length > 0) {
        await db.insert(finTransfers).values(
          due.map((date) => ({
            date,
            amountPaise: rule.amountPaise,
            fromAccountId: rule.accountId,
            fromPocketId: rule.accountId ? rule.pocketId : null,
            toHoldingId: rule.holdingId,
            note: rule.note ?? rule.name,
            recurringId: rule.id,
          })),
        );
      }
    } else {
      const existingRows = await db
        .select({ date: transactions.date })
        .from(transactions)
        .where(eq(transactions.recurringId, rule.id));
      const existing = new Set(existingRows.map((row) => row.date));

      const missing = occurrences.filter((date) => !existing.has(date));
      if (missing.length > 0) {
        await db.insert(transactions).values(
          missing.map((date) => ({
            date,
            amountPaise: rule.amountPaise,
            type: rule.type,
            categoryId: rule.categoryId,
            account: rule.account,
            accountId: rule.accountId,
            pocketId: rule.pocketId,
            note: rule.note ?? rule.name,
            recurringId: rule.id,
          })),
        );
        created += missing.length;
        createdDates.push(...missing);
      }
    }

    const latest = occurrences[occurrences.length - 1];
    if (latest && (!rule.lastRunDate || latest > rule.lastRunDate)) {
      await db
        .update(recurringTransactions)
        .set({ lastRunDate: latest, updatedAt: new Date() })
        .where(eq(recurringTransactions.id, rule.id));
    }
  }

  return { created, dates: [...new Set(createdDates)].sort() };
}

/* -------------------------------------------------------------------------- */
/* Budgets                                                                    */
/* -------------------------------------------------------------------------- */

export async function upsertBudget(
  categoryId: string,
  month: ISOMonth,
  limitPaise: number,
): Promise<void> {
  const db = await getDb();
  await db
    .insert(budgets)
    .values({ categoryId, month, limitPaise })
    .onConflictDoUpdate({
      target: [budgets.categoryId, budgets.month],
      set: { limitPaise, updatedAt: new Date() },
    });
}

export async function updateBudgetById(id: string, limitPaise: number): Promise<void> {
  const db = await getDb();
  await db.update(budgets).set({ limitPaise, updatedAt: new Date() }).where(eq(budgets.id, id));
}

export async function deleteBudget(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(budgets).where(eq(budgets.id, id));
}

export async function copyBudgetsFromMonth(
  fromMonth: ISOMonth,
  toMonth: ISOMonth,
): Promise<number> {
  const db = await getDb();
  const source = await db.select().from(budgets).where(eq(budgets.month, fromMonth));
  if (source.length === 0) return 0;
  const targetExisting = await db
    .select({ categoryId: budgets.categoryId })
    .from(budgets)
    .where(eq(budgets.month, toMonth));
  const existing = new Set(targetExisting.map((row) => row.categoryId));
  const toInsert = source
    .filter((row) => !existing.has(row.categoryId))
    .map((row) => ({ categoryId: row.categoryId, month: toMonth, limitPaise: row.limitPaise }));
  if (toInsert.length === 0) return 0;
  await db.insert(budgets).values(toInsert).onConflictDoNothing();
  return toInsert.length;
}

export async function getBudgetVsActual(month: ISOMonth): Promise<BudgetVsActualRow[]> {
  const db = await getDb();
  const { start, end } = monthKeyPeriod(month);
  const rows = await db
    .select({
      budgetId: budgets.id,
      categoryId: budgets.categoryId,
      name: finCategories.name,
      color: finCategories.color,
      icon: finCategories.icon,
      limitPaise: budgets.limitPaise,
    })
    .from(budgets)
    .innerJoin(finCategories, eq(budgets.categoryId, finCategories.id))
    .where(eq(budgets.month, month));

  const spentRows = await db
    .select({
      categoryId: transactions.categoryId,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.type, "expense"),
        gte(transactions.date, start),
        lte(transactions.date, end),
      ),
    )
    .groupBy(transactions.categoryId);
  const spentByCategory = new Map(
    spentRows.map((row) => [row.categoryId ?? "", Number(row.total ?? 0)]),
  );

  const result = rows.map((row) => {
    const spentPaise = spentByCategory.get(row.categoryId) ?? 0;
    const pct = row.limitPaise > 0 ? (spentPaise / row.limitPaise) * 100 : spentPaise > 0 ? 100 : 0;
    return {
      budgetId: row.budgetId,
      categoryId: row.categoryId,
      name: row.name,
      color: row.color,
      icon: row.icon,
      limitPaise: row.limitPaise,
      spentPaise,
      pct: Math.round(pct * 10) / 10,
      status: spentPaise > row.limitPaise ? "over" : budgetStatus(pct),
    };
  });
  result.sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name));
  return result;
}

export async function getBudgetTotals(month: ISOMonth): Promise<{
  limitPaise: number;
  spentPaise: number;
  remainingPaise: number;
}> {
  const rows = await getBudgetVsActual(month);
  const limitPaise = rows.reduce((total, row) => total + row.limitPaise, 0);
  const spentPaise = rows.reduce((total, row) => total + row.spentPaise, 0);
  return { limitPaise, spentPaise, remainingPaise: limitPaise - spentPaise };
}

/**
 * Scheduler hook: awards XP once when a finished month stayed within every
 * budget. Requires at least one budget for that month and the month to be over.
 */
export async function checkMonthBudgetXP(
  month: ISOMonth,
): Promise<{ awarded: boolean; underBudget: boolean; xp: number; month: ISOMonth }> {
  const today = await todayInAppTz();
  const { end } = monthKeyPeriod(month);
  if (today <= end) {
    return { awarded: false, underBudget: false, xp: 0, month };
  }
  const rows = await getBudgetVsActual(month);
  if (rows.length === 0) {
    return { awarded: false, underBudget: false, xp: 0, month };
  }
  const underBudget = rows.every((row) => row.spentPaise <= row.limitPaise);
  if (!underBudget) {
    return { awarded: false, underBudget: false, xp: 0, month };
  }
  try {
    const result = await award({
      module: "finance",
      sourceId: month,
      reason: "budget.month_kept",
    });
    return {
      awarded: result.created,
      underBudget: true,
      xp: result.created ? result.xp : 0,
      month,
    };
  } catch {
    return { awarded: false, underBudget: true, xp: 0, month };
  }
}

/* -------------------------------------------------------------------------- */
/* Savings                                                                    */
/* -------------------------------------------------------------------------- */

export async function listSavingsGoals(): Promise<SavingsGoal[]> {
  const db = await getDb();
  return db.select().from(savingsGoals).orderBy(asc(savingsGoals.createdAt));
}

export async function listSavingsEntries(goalId?: string): Promise<SavingsEntry[]> {
  const db = await getDb();
  return db
    .select()
    .from(savingsEntries)
    .where(goalId ? eq(savingsEntries.goalId, goalId) : undefined)
    .orderBy(desc(savingsEntries.date), desc(savingsEntries.createdAt));
}

export type SavingsGoalInput = {
  name: string;
  targetPaise: number;
  deadline: ISODate | null;
  note: string | null;
};

export async function createSavingsGoal(input: SavingsGoalInput): Promise<SavingsGoal> {
  const db = await getDb();
  const [row] = await db.insert(savingsGoals).values(input).returning();
  return row;
}

export async function updateSavingsGoal(
  id: string,
  input: SavingsGoalInput,
): Promise<SavingsGoal | null> {
  const db = await getDb();
  const [row] = await db
    .update(savingsGoals)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(savingsGoals.id, id))
    .returning();
  return row ?? null;
}

export async function deleteSavingsGoal(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(savingsGoals).where(eq(savingsGoals.id, id));
}

export async function addSavingsEntry(
  goalId: string,
  date: ISODate,
  amountPaise: number,
  note: string | null,
): Promise<SavingsEntry> {
  const db = await getDb();
  const [row] = await db
    .insert(savingsEntries)
    .values({ goalId, date, amountPaise, note })
    .returning();
  return row;
}

export async function deleteSavingsEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(savingsEntries).where(eq(savingsEntries.id, id));
}

export async function getSavingsGoalsWithProgress(today?: ISODate): Promise<SavingsGoalProgress[]> {
  const day = today ?? (await todayInAppTz());
  const goals = await listSavingsGoals();
  if (goals.length === 0) return [];
  const entries = await listSavingsEntries();
  const byGoal = new Map<string, SavingsEntry[]>();
  for (const entry of entries) {
    const list = byGoal.get(entry.goalId) ?? [];
    list.push(entry);
    byGoal.set(entry.goalId, list);
  }
  const currentMonth = toISOMonth(day);

  return goals.map((goal) => {
    const goalEntries = byGoal.get(goal.id) ?? [];
    const savedPaise = goalEntries.reduce((total, entry) => total + entry.amountPaise, 0);
    const remainingPaise = Math.max(0, goal.targetPaise - savedPaise);
    const pct = goal.targetPaise > 0 ? Math.min(100, (savedPaise / goal.targetPaise) * 100) : 0;

    let requiredMonthlyPaise: number | null = null;
    if (goal.deadline && remainingPaise > 0) {
      const deadlineMonth = toISOMonth(goal.deadline);
      const monthsLeft = Math.max(1, monthsBetween(currentMonth, deadlineMonth) + 1);
      requiredMonthlyPaise = Math.ceil(remainingPaise / monthsLeft);
    } else if (goal.deadline) {
      requiredMonthlyPaise = 0;
    }

    let projectedDate: ISODate | null = null;
    if (remainingPaise === 0) {
      projectedDate = day;
    } else if (goalEntries.length > 0) {
      const dates = goalEntries.map((entry) => entry.date).sort();
      const firstDate = dates[0];
      const monthsElapsed = Math.max(1, monthsBetween(toISOMonth(firstDate), currentMonth) + 1);
      const avgMonthly = savedPaise / monthsElapsed;
      if (avgMonthly > 0) {
        const monthsNeeded = Math.ceil(remainingPaise / avgMonthly);
        const projectedMonth = addMonthsToMonth(currentMonth, monthsNeeded);
        const [py, pm] = projectedMonth.split("-").map(Number);
        projectedDate = `${py}-${pad2(pm)}-${pad2(daysInMonth(py, pm))}`;
      }
    }

    const sortedDates = goalEntries.map((entry) => entry.date).sort();
    return {
      goal,
      savedPaise,
      remainingPaise,
      pct: Math.round(pct * 10) / 10,
      requiredMonthlyPaise,
      projectedDate,
      entryCount: goalEntries.length,
      lastEntryDate: sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Analytics helpers (shared with the analytics module)                       */
/* -------------------------------------------------------------------------- */

export async function getMonthlyTotals(range: Period): Promise<MonthlyTotal[]> {
  const db = await getDb();
  const rows = await db
    .select({
      month: sql<string>`substr(${transactions.date}, 1, 7)`,
      type: transactions.type,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
    })
    .from(transactions)
    .where(and(gte(transactions.date, range.start), lte(transactions.date, range.end)))
    .groupBy(sql`substr(${transactions.date}, 1, 7)`, transactions.type);

  const months = monthKeysInRange(range);
  const map = new Map<ISOMonth, { income: number; expense: number }>();
  for (const month of months) map.set(month, { income: 0, expense: 0 });
  for (const row of rows) {
    const entry = map.get(row.month) ?? { income: 0, expense: 0 };
    if (row.type === "income") entry.income += Number(row.total ?? 0);
    else entry.expense += Number(row.total ?? 0);
    map.set(row.month, entry);
  }
  return [...map.entries()].map(([month, totals]) => ({
    month,
    income: totals.income,
    expense: totals.expense,
    net: totals.income - totals.expense,
  }));
}

export async function getCategoryBreakdown(
  range: Period,
  type: FinType = "expense",
): Promise<CategoryBreakdownRow[]> {
  const db = await getDb();
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      name: finCategories.name,
      color: finCategories.color,
      icon: finCategories.icon,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
    })
    .from(transactions)
    .leftJoin(finCategories, eq(transactions.categoryId, finCategories.id))
    .where(
      and(
        eq(transactions.type, type),
        gte(transactions.date, range.start),
        lte(transactions.date, range.end),
      ),
    )
    .groupBy(transactions.categoryId, finCategories.name, finCategories.color, finCategories.icon);

  return rows
    .map((row) => ({
      categoryId: row.categoryId,
      name: row.name ?? "Uncategorized",
      color: row.color ?? "gray",
      icon: row.icon ?? "circle",
      total: Number(row.total ?? 0),
    }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total);
}

export async function getSavingsCurve(range: Period): Promise<SavingsCurvePoint[]> {
  const db = await getDb();
  const months = monthKeysInRange(range);
  if (months.length === 0) return [];
  const rows = await db
    .select({
      month: sql<string>`substr(${savingsEntries.date}, 1, 7)`,
      total: sql<number>`coalesce(sum(${savingsEntries.amountPaise}), 0)`,
    })
    .from(savingsEntries)
    .where(lte(savingsEntries.date, range.end))
    .groupBy(sql`substr(${savingsEntries.date}, 1, 7)`)
    .orderBy(sql`substr(${savingsEntries.date}, 1, 7)`);

  const firstMonth = months[0];
  let cumulative = 0;
  const contributedByMonth = new Map<ISOMonth, number>();
  for (const row of rows) {
    const amount = Number(row.total ?? 0);
    if (row.month < firstMonth) cumulative += amount;
    else contributedByMonth.set(row.month, amount);
  }
  return months.map((month) => {
    const contributedPaise = contributedByMonth.get(month) ?? 0;
    cumulative += contributedPaise;
    return { month, contributedPaise, totalPaise: cumulative };
  });
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

export async function getMonthSummary(month: ISOMonth): Promise<MonthSummary> {
  const db = await getDb();
  const { start, end } = monthKeyPeriod(month);
  const rows = await db
    .select({
      type: transactions.type,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .where(and(gte(transactions.date, start), lte(transactions.date, end)))
    .groupBy(transactions.type);

  let income = 0;
  let expense = 0;
  let txCount = 0;
  for (const row of rows) {
    if (row.type === "income") income = Number(row.total ?? 0);
    else expense = Number(row.total ?? 0);
    txCount += Number(row.count ?? 0);
  }
  const net = income - expense;
  const savingsRate = income > 0 ? Math.round((net / income) * 1000) / 10 : null;
  return { month, income, expense, net, txCount, savingsRate };
}

export async function getFinanceOverview(month: ISOMonth): Promise<FinanceOverview> {
  const prevMonth = addMonthsToMonth(month, -1);
  const range = monthKeyPeriod(month);
  const chartRange: Period = {
    start: monthKeyPeriod(addMonthsToMonth(month, -5)).start,
    end: range.end,
  };
  const [summary, previous, monthlyTotals, categoryBreakdown, budgetHealth, recentTransactions] =
    await Promise.all([
      getMonthSummary(month),
      getMonthSummary(prevMonth),
      getMonthlyTotals(chartRange),
      getCategoryBreakdown(range, "expense"),
      getBudgetVsActual(month),
      listTransactions({ month, limit: 6 }),
    ]);
  return {
    month,
    summary,
    previous,
    monthlyTotals,
    categoryBreakdown,
    budgetHealth,
    recentTransactions,
  };
}
