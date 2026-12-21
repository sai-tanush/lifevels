import { and, desc, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { finAccounts, finCategories, transactions } from "@/server/db/schema";
import {
  addDays,
  addMonthsToMonth,
  daysOfMonth,
  diffDays,
  endOfISOWeek,
  monthKeyPeriod,
  startOfISOWeek,
  todayISO,
  toISOMonth,
  weekDays,
  type ISODate,
  type ISOMonth,
  type Period,
} from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { getBudgetTotals, type CategoryBreakdownRow } from "./finance";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type SpendingFilters = {
  /** Account id, or "none" for expenses not linked to an account. */
  accountId?: string | "none";
  categoryId?: string;
};

export type SpendingTransaction = {
  id: string;
  date: ISODate;
  amountPaise: number;
  note: string | null;
  accountId: string | null;
  accountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
};

export type DailySpending = {
  date: ISODate;
  totalPaise: number;
};

export type SpendingDay = {
  date: ISODate;
  totalPaise: number;
  count: number;
  transactions: SpendingTransaction[];
  previousDayTotalPaise: number;
  /** 30 days ending on `date` (inclusive), missing days filled with 0. */
  series: DailySpending[];
};

export type SpendingComparison = {
  /** True for the current week/month: compare only the elapsed days of the previous period. */
  sameDays: boolean;
  previousStart: ISODate;
  previousEnd: ISODate;
};

export type SpendingWeek = {
  weekStart: ISODate;
  weekEnd: ISODate;
  totalPaise: number;
  count: number;
  /** Seven Mon–Sun days, missing days filled with 0. */
  days: DailySpending[];
  categories: CategoryBreakdownRow[];
  previousWeekTotalPaise: number;
  changePct: number | null;
  comparison: SpendingComparison;
  topExpenses: SpendingTransaction[];
};

export type SpendingWeekTotal = {
  /** Monday of the ISO week. */
  weekStart: ISODate;
  weekEnd: ISODate;
  /** First and last day of this week that fall inside the month. */
  start: ISODate;
  end: ISODate;
  totalPaise: number;
};

export type SpendingMonth = {
  month: ISOMonth;
  totalPaise: number;
  count: number;
  /** Every day of the month, missing days filled with 0. */
  days: DailySpending[];
  weeks: SpendingWeekTotal[];
  categories: CategoryBreakdownRow[];
  previousMonthTotalPaise: number;
  changePct: number | null;
  comparison: SpendingComparison;
  /** Total divided by elapsed days: month-to-date for the current month, full month otherwise. */
  averagePerDayPaise: number;
  elapsedDays: number;
  budget: {
    limitPaise: number;
    spentPaise: number;
    remainingPaise: number;
  };
};

/* -------------------------------------------------------------------------- */
/* Pure helpers                                                               */
/* -------------------------------------------------------------------------- */

/** Rounded percentage change; null when there is no previous total to compare to. */
export function spendingChangePct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

/** Comparison range for a week: the same elapsed days for the current week, full week otherwise. */
export function weekComparison(weekStart: ISODate, today: ISODate): SpendingComparison {
  const previousStart = addDays(weekStart, -7);
  const fullEnd = addDays(weekStart, -1);
  if (weekStart !== startOfISOWeek(today)) {
    return { sameDays: false, previousStart, previousEnd: fullEnd };
  }
  const elapsedDays = Math.min(7, Math.max(1, diffDays(today, weekStart) + 1));
  return {
    sameDays: true,
    previousStart,
    previousEnd: addDays(previousStart, elapsedDays - 1),
  };
}

/** Comparison range for a month: the same elapsed days for the current month, full month otherwise. */
export function monthComparison(month: ISOMonth, today: ISODate): SpendingComparison {
  const previousRange = monthKeyPeriod(addMonthsToMonth(month, -1));
  if (month !== toISOMonth(today)) {
    return {
      sameDays: false,
      previousStart: previousRange.start,
      previousEnd: previousRange.end,
    };
  }
  const elapsedDays = Number(today.slice(8, 10));
  const previousDays = diffDays(previousRange.end, previousRange.start) + 1;
  return {
    sameDays: true,
    previousStart: previousRange.start,
    previousEnd: addDays(previousRange.start, Math.min(elapsedDays, previousDays) - 1),
  };
}

/** Days used for the per-day average: month-to-date for the current month. */
export function elapsedDaysForMonth(month: ISOMonth, today: ISODate): number {
  const currentMonth = toISOMonth(today);
  if (month === currentMonth) return Number(today.slice(8, 10));
  if (month < currentMonth) {
    const [year, monthNumber] = month.split("-").map(Number);
    return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  }
  return 0;
}

/* -------------------------------------------------------------------------- */
/* Query helpers                                                              */
/* -------------------------------------------------------------------------- */

function expenseWhere(filters: SpendingFilters, range?: Period): SQL {
  const conditions: SQL[] = [eq(transactions.type, "expense")];
  if (range) {
    conditions.push(gte(transactions.date, range.start), lte(transactions.date, range.end));
  }
  if (filters.accountId === "none") {
    conditions.push(isNull(transactions.accountId));
  } else if (filters.accountId) {
    conditions.push(eq(transactions.accountId, filters.accountId));
  }
  if (filters.categoryId) conditions.push(eq(transactions.categoryId, filters.categoryId));
  return and(...conditions) ?? conditions[0];
}

const transactionSelection = {
  id: transactions.id,
  date: transactions.date,
  amountPaise: transactions.amountPaise,
  note: transactions.note,
  accountId: transactions.accountId,
  accountName: sql<string | null>`coalesce(${finAccounts.name}, ${transactions.account})`,
  categoryId: transactions.categoryId,
  categoryName: finCategories.name,
  categoryColor: finCategories.color,
  categoryIcon: finCategories.icon,
};

type DailyRow = { date: ISODate; totalPaise: number; count: number };

async function dailyTotals(
  start: ISODate,
  end: ISODate,
  filters: SpendingFilters,
): Promise<Map<ISODate, DailyRow>> {
  const db = await getDb();
  const rows = await db
    .select({
      date: transactions.date,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .where(expenseWhere(filters, { start, end }))
    .groupBy(transactions.date);
  return new Map(
    rows.map((row) => [
      row.date,
      {
        date: row.date,
        totalPaise: Number(row.total ?? 0),
        count: Number(row.count ?? 0),
      },
    ]),
  );
}

async function sumForRange(
  start: ISODate,
  end: ISODate,
  filters: SpendingFilters,
): Promise<{ totalPaise: number; count: number }> {
  const db = await getDb();
  const [row] = await db
    .select({
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .where(expenseWhere(filters, { start, end }));
  return { totalPaise: Number(row?.total ?? 0), count: Number(row?.count ?? 0) };
}

async function categoryBreakdown(
  range: Period,
  filters: SpendingFilters,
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
    .where(expenseWhere(filters, range))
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

async function topExpenses(
  range: Period,
  filters: SpendingFilters,
  limit: number,
): Promise<SpendingTransaction[]> {
  const db = await getDb();
  const rows = await db
    .select(transactionSelection)
    .from(transactions)
    .leftJoin(finCategories, eq(transactions.categoryId, finCategories.id))
    .leftJoin(finAccounts, eq(transactions.accountId, finAccounts.id))
    .where(expenseWhere(filters, range))
    .orderBy(desc(transactions.amountPaise), desc(transactions.createdAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, amountPaise: Number(row.amountPaise) }));
}

function fillDates(dates: ISODate[], map: Map<ISODate, DailyRow>): DailySpending[] {
  return dates.map((date) => ({ date, totalPaise: map.get(date)?.totalPaise ?? 0 }));
}

/* -------------------------------------------------------------------------- */
/* Reads                                                                      */
/* -------------------------------------------------------------------------- */

export async function getSpendingDay(
  date: ISODate,
  filters: SpendingFilters = {},
): Promise<SpendingDay> {
  const db = await getDb();
  const seriesStart = addDays(date, -29);
  const previousDate = addDays(date, -1);
  const [rows, previous, dayMap, seriesMap] = await Promise.all([
    db
      .select(transactionSelection)
      .from(transactions)
      .leftJoin(finCategories, eq(transactions.categoryId, finCategories.id))
      .leftJoin(finAccounts, eq(transactions.accountId, finAccounts.id))
      .where(expenseWhere(filters, { start: date, end: date }))
      .orderBy(desc(transactions.createdAt), desc(transactions.id)),
    sumForRange(previousDate, previousDate, filters),
    dailyTotals(date, date, filters),
    dailyTotals(seriesStart, date, filters),
  ]);

  const list: SpendingTransaction[] = rows.map((row) => ({
    ...row,
    amountPaise: Number(row.amountPaise),
  }));
  const dayRow = dayMap.get(date);
  const seriesDates = Array.from({ length: 30 }, (_, index) => addDays(date, index - 29));

  return {
    date,
    totalPaise: dayRow?.totalPaise ?? 0,
    count: dayRow?.count ?? list.length,
    transactions: list,
    previousDayTotalPaise: previous.totalPaise,
    series: fillDates(seriesDates, seriesMap),
  };
}

export async function getSpendingWeek(
  date: ISODate,
  filters: SpendingFilters = {},
  today?: ISODate,
): Promise<SpendingWeek> {
  const days = weekDays(date);
  const start = days[0];
  const end = days[days.length - 1];
  const todayDate = today ?? todayISO((await getAppSettings()).timezone);
  const comparison = weekComparison(start, todayDate);

  const [map, previous, categories, top] = await Promise.all([
    dailyTotals(start, end, filters),
    sumForRange(comparison.previousStart, comparison.previousEnd, filters),
    categoryBreakdown({ start, end }, filters),
    topExpenses({ start, end }, filters, 5),
  ]);

  let totalPaise = 0;
  let count = 0;
  for (const day of days) {
    const row = map.get(day);
    totalPaise += row?.totalPaise ?? 0;
    count += row?.count ?? 0;
  }

  return {
    weekStart: start,
    weekEnd: end,
    totalPaise,
    count,
    days: fillDates(days, map),
    categories,
    previousWeekTotalPaise: previous.totalPaise,
    changePct: spendingChangePct(totalPaise, previous.totalPaise),
    comparison,
    topExpenses: top,
  };
}

function buildWeekTotals(days: ISODate[], map: Map<ISODate, DailyRow>): SpendingWeekTotal[] {
  const groups: SpendingWeekTotal[] = [];
  let current: SpendingWeekTotal | null = null;
  for (const date of days) {
    const weekStart = startOfISOWeek(date);
    if (!current || current.weekStart !== weekStart) {
      current = {
        weekStart,
        weekEnd: endOfISOWeek(date),
        start: date,
        end: date,
        totalPaise: 0,
      };
      groups.push(current);
    }
    current.end = date;
    current.totalPaise += map.get(date)?.totalPaise ?? 0;
  }
  return groups;
}

export async function getSpendingMonth(
  month: ISOMonth,
  filters: SpendingFilters = {},
  today?: ISODate,
): Promise<SpendingMonth> {
  const dates = daysOfMonth(month);
  const { start, end } = monthKeyPeriod(month);
  const todayDate = today ?? todayISO((await getAppSettings()).timezone);
  const comparison = monthComparison(month, todayDate);

  const [map, previous, categories, budget] = await Promise.all([
    dailyTotals(start, end, filters),
    sumForRange(comparison.previousStart, comparison.previousEnd, filters),
    categoryBreakdown({ start, end }, filters),
    getBudgetTotals(month),
  ]);

  let totalPaise = 0;
  let count = 0;
  for (const date of dates) {
    const row = map.get(date);
    totalPaise += row?.totalPaise ?? 0;
    count += row?.count ?? 0;
  }

  const elapsedDays = elapsedDaysForMonth(month, todayDate);
  const averagePerDayPaise = elapsedDays > 0 ? Math.round(totalPaise / elapsedDays) : 0;

  return {
    month,
    totalPaise,
    count,
    days: fillDates(dates, map),
    weeks: buildWeekTotals(dates, map),
    categories,
    previousMonthTotalPaise: previous.totalPaise,
    changePct: spendingChangePct(totalPaise, previous.totalPaise),
    comparison,
    averagePerDayPaise,
    elapsedDays,
    budget,
  };
}

/** True when at least one expense is not linked to an account. */
export async function hasExpenseWithoutAccount(): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.type, "expense"), isNull(transactions.accountId)))
    .limit(1);
  return rows.length > 0;
}
