import { and, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { finAccounts, transactions } from "@/server/db/schema";
import {
  addMonthsToMonth,
  monthKeyPeriod,
  toISOMonth,
  todayISO,
  type ISODate,
  type ISOMonth,
  type Period,
} from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { getNetWorth } from "./networth";

export type NetWorthTrendPoint = {
  month: ISOMonth;
  asOf: ISODate;
  netWorthPaise: number;
  inAccountsPaise: number;
  heldForOthersPaise: number;
  investmentsPaise: number;
  investedPaise: number;
  liabilitiesPaise: number;
};

export type InvestmentTrendPoint = {
  month: ISOMonth;
  asOf: ISODate;
  investedPaise: number;
  valuePaise: number;
};

export type AccountSpendingRow = {
  accountId: string | null;
  name: string;
  totalPaise: number;
  count: number;
};

export type FinanceInsights = {
  start: ISODate;
  end: ISODate;
  netWorthTrend: NetWorthTrendPoint[];
  investmentTrend: InvestmentTrendPoint[];
  spendingByAccount: AccountSpendingRow[];
  totalSpendingPaise: number;
};

function monthsBetween(startMonth: ISOMonth, endMonth: ISOMonth): number {
  const [sy, sm] = startMonth.split("-").map(Number);
  const [ey, em] = endMonth.split("-").map(Number);
  return (ey - sy) * 12 + (em - sm);
}

/** Month keys covering a date range, capped at ten years. */
export function monthKeysInPeriod(range: Pick<Period, "start" | "end">): ISOMonth[] {
  const startMonth = toISOMonth(range.start);
  const endMonth = toISOMonth(range.end);
  const span = monthsBetween(startMonth, endMonth);
  if (span < 0) return [];
  const capped = Math.min(span, 120);
  const keys: ISOMonth[] = [];
  for (let i = 0; i <= capped; i += 1) keys.push(addMonthsToMonth(startMonth, i));
  return keys;
}

function earlierDate(a: ISODate, b: ISODate): ISODate {
  return a <= b ? a : b;
}

/** Expense totals grouped by account for a date range; unlinked rows become "No account". */
export async function getSpendingByAccount(range: Period): Promise<AccountSpendingRow[]> {
  const db = await getDb();
  const rows = await db
    .select({
      accountId: transactions.accountId,
      name: finAccounts.name,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .leftJoin(finAccounts, eq(transactions.accountId, finAccounts.id))
    .where(
      and(
        eq(transactions.type, "expense"),
        gte(transactions.date, range.start),
        lte(transactions.date, range.end),
      ),
    )
    .groupBy(transactions.accountId, finAccounts.name);

  return rows
    .map((row) => ({
      accountId: row.accountId ?? null,
      name: row.accountId ? (row.name ?? "Unknown account") : "No account",
      totalPaise: Number(row.total ?? 0),
      count: Number(row.count ?? 0),
    }))
    .filter((row) => row.totalPaise > 0)
    .sort((a, b) => b.totalPaise - a.totalPaise || a.name.localeCompare(b.name));
}

/**
 * Monthly net worth and investment trends for a range, plus spending by
 * account. Each month is measured at month end, capped at the range end and
 * today so the current month always reflects what has happened so far.
 */
export async function getFinanceInsights(options: {
  start: ISODate;
  end: ISODate;
  today?: ISODate;
}): Promise<FinanceInsights> {
  const { start, end } = options;
  const today = options.today ?? todayISO((await getAppSettings()).timezone);
  const months = monthKeysInPeriod({ start, end });

  const [netWorthRows, spendingByAccount] = await Promise.all([
    Promise.all(
      months.map(async (month) => {
        const monthEnd = monthKeyPeriod(month).end;
        const asOf = earlierDate(earlierDate(monthEnd, end), today);
        return { month, asOf, netWorth: await getNetWorth(asOf) };
      }),
    ),
    getSpendingByAccount({ start, end }),
  ]);

  const netWorthTrend: NetWorthTrendPoint[] = netWorthRows.map(({ month, asOf, netWorth }) => ({
    month,
    asOf,
    netWorthPaise: netWorth.netWorthPaise,
    inAccountsPaise: netWorth.inAccountsPaise,
    heldForOthersPaise: netWorth.heldForOthersPaise,
    investmentsPaise: netWorth.investmentsPaise,
    investedPaise: netWorth.investedPaise,
    liabilitiesPaise: netWorth.liabilitiesPaise,
  }));

  const investmentTrend: InvestmentTrendPoint[] = netWorthRows.map(({ month, asOf, netWorth }) => ({
    month,
    asOf,
    investedPaise: netWorth.investedPaise,
    valuePaise: netWorth.investmentsPaise,
  }));

  return {
    start,
    end,
    netWorthTrend,
    investmentTrend,
    spendingByAccount,
    totalSpendingPaise: spendingByAccount.reduce((sum, row) => sum + row.totalPaise, 0),
  };
}
