import { diffDays, formatDate, formatDayMonth } from "@/lib/dates";
import { INVESTMENT_TYPES, investmentTypeLabel } from "@/lib/investments";
import { holdingValue, type HoldingFlow } from "@/lib/ledger";

const KNOWN_TYPES = new Set<string>(INVESTMENT_TYPES.map((item) => item.value));

/** Types the user typed themselves (anything outside the suggested list), sorted by label. */
export function customTypesFromHoldings(holdings: { type: string }[]): string[] {
  const seen = new Set<string>();
  for (const holding of holdings) {
    const type = holding.type.trim();
    if (type && !KNOWN_TYPES.has(type)) seen.add(type);
  }
  return [...seen].sort((a, b) => investmentTypeLabel(a).localeCompare(investmentTypeLabel(b)));
}

/** A valuation is stale when it is older than `staleDays` days. Never-valued holdings are not stale. */
export function isValuationStale(
  lastValuationDate: string | null,
  today: string,
  staleDays = 45,
): boolean {
  if (!lastValuationDate) return false;
  return diffDays(today, lastValuationDate) > staleDays;
}

/** "Updated 12 Mar" or "Not valued yet". */
export function valuationUpdatedLabel(lastValuationDate: string | null): string {
  if (!lastValuationDate) return "Not valued yet";
  return `Updated ${formatDayMonth(lastValuationDate)}`;
}

export type HoldingTimelinePoint = {
  date: string;
  label: string;
  full: string;
  valuePaise: number;
  investedPaise: number;
};

/**
 * Value and invested amount on every date something changed (contribution or
 * valuation), ending today. Points are ordered oldest first.
 */
export function buildHoldingTimeline(
  flows: HoldingFlow[],
  valuations: { date: string; valuePaise: number }[],
  today: string,
): HoldingTimelinePoint[] {
  const dates = new Set<string>();
  for (const flow of flows) {
    if (flow.date <= today) dates.add(flow.date);
  }
  for (const valuation of valuations) {
    if (valuation.date <= today) dates.add(valuation.date);
  }
  if (dates.size > 0) dates.add(today);
  const ordered = [...dates].sort();
  return ordered.map((date) => {
    const result = holdingValue(flows, valuations, date);
    return {
      date,
      label: formatDayMonth(date),
      full: formatDate(date),
      valuePaise: result.valuePaise,
      investedPaise: result.investedPaise,
    };
  });
}

export type HoldingGroupInput = {
  type: string;
  valuePaise: number;
  investedPaise: number;
};

/** Groups holdings by type, highest value first, and labels each type. */
export function groupByInvestmentType<T extends HoldingGroupInput>(
  items: T[],
): { type: string; label: string; valuePaise: number; investedPaise: number; items: T[] }[] {
  const groups = new Map<string, { type: string; valuePaise: number; investedPaise: number; items: T[] }>();
  for (const item of items) {
    const entry = groups.get(item.type) ?? {
      type: item.type,
      valuePaise: 0,
      investedPaise: 0,
      items: [],
    };
    entry.valuePaise += item.valuePaise;
    entry.investedPaise += item.investedPaise;
    entry.items.push(item);
    groups.set(item.type, entry);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, label: investmentTypeLabel(group.type) }))
    .sort((a, b) => b.valuePaise - a.valuePaise || a.label.localeCompare(b.label));
}
