import {
  addMonthsToMonth,
  monthKeyPeriod,
  todayISO,
  toISOMonth,
  type ISODate,
  type ISOMonth,
} from "@/lib/dates";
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
