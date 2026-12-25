import { sql } from "drizzle-orm";
import {
  addMonthsToMonth,
  monthKeyPeriod,
  todayISO,
  toISOMonth,
  type ISODate,
  type ISOMonth,
} from "@/lib/dates";
import { getDb } from "@/server/db/context";
import { finAccounts, finTransfers, invValuations, transactions } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { computeNetWorth, type NetWorth } from "@/lib/ledger";
import { getAccountBalances } from "./accounts";
import { getPortfolio } from "./investments";

export type { NetWorth } from "@/lib/ledger";

export type NetWorthPoint = NetWorth & { month: ISOMonth };

async function todayInAppTz(): Promise<ISODate> {
  const { timezone } = await getAppSettings();
  return todayISO(timezone);
}

export async function getNetWorth(asOf?: ISODate): Promise<NetWorth> {
  const day = asOf ?? (await todayInAppTz());
  const [balances, portfolio] = await Promise.all([
    getAccountBalances({ asOf: day, includeArchived: true }),
    getPortfolio({ asOf: day, includeArchived: true }),
  ]);
  return computeNetWorth(day, balances, portfolio);
}

/**
 * Net worth at the end of each of the last `months` months (the current
 * month is measured as of today). Computed from history, so no snapshots
 * are needed and back-dated entries are reflected.
 */
export async function getNetWorthSeries(months = 12, today?: ISODate): Promise<NetWorthPoint[]> {
  const day = today ?? (await todayInAppTz());
  const current = toISOMonth(day);
  const points: NetWorthPoint[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const month = addMonthsToMonth(current, -i);
    const end = i === 0 ? day : monthKeyPeriod(month).end;
    points.push({ month, ...(await getNetWorth(end)) });
  }
  return points;
}

/**
 * Earliest dated finance data that can give net worth a prior-month baseline:
 * account opening dates, transaction or transfer dates and investment
 * valuation snapshots.
 */
export async function getNetWorthHistoryStart(): Promise<ISODate | null> {
  const db = await getDb();
  const [accountRow] = await db
    .select({ value: sql<string | null>`min(${finAccounts.openingDate})` })
    .from(finAccounts);
  const [transactionRow] = await db
    .select({ value: sql<string | null>`min(${transactions.date})` })
    .from(transactions);
  const [transferRow] = await db
    .select({ value: sql<string | null>`min(${finTransfers.date})` })
    .from(finTransfers);
  const [valuationRow] = await db
    .select({ value: sql<string | null>`min(${invValuations.date})` })
    .from(invValuations);
  const dates = [
    accountRow?.value,
    transactionRow?.value,
    transferRow?.value,
    valuationRow?.value,
  ].filter((value): value is string => Boolean(value));
  if (dates.length === 0) return null;
  return dates.sort()[0] ?? null;
}
