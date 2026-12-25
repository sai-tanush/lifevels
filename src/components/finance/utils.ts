import { addDays, formatDayMonth, isValidISODate } from "@/lib/dates";
import { formatINR, evaluateMoneyExpression, isMathAmount, parseAmount } from "@/lib/money";

export { evaluateMoneyExpression };

/** Format integer paise as a plain rupee string suitable for an input field. */
export function paiseToInput(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

/** Indian digit grouping: 120000 → "1,20,000". Expects digits only. */
export function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${lastThree}`;
}

function groupNumberToken(token: string): string {
  const [integerPart, ...decimalParts] = token.split(".");
  const grouped = groupIndianDigits(integerPart);
  if (decimalParts.length === 0) return grouped;
  return `${grouped}.${decimalParts.join("")}`;
}

/**
 * Format a raw amount string for display while typing. Every number token gets
 * Indian grouping, so "120000" reads "1,20,000" and "1200+80" reads "1,200+80".
 */
export function formatMoneyDisplay(raw: string): string {
  if (!raw) return "";
  return raw.replace(/\d+(\.\d*)?|\.\d+/g, (token) => groupNumberToken(token));
}

/**
 * Keep the raw amount close to what the person typed so validation can explain
 * bad input (letters, extra decimals, over-long values) instead of silently
 * changing it. Only grouping separators, ₹ signs and spaces are stripped; the
 * display layer adds Indian grouping back.
 */
export function sanitizeMoneyInput(raw: string): string {
  let cleaned = raw.replace(/[₹,\s]/g, "");
  if (cleaned.length > 48) cleaned = cleaned.slice(0, 48);
  return cleaned;
}

/** True when the input looks like a quick-math expression rather than a plain amount. */
export function hasMathExpression(raw: string): boolean {
  return isMathAmount(raw);
}

/**
 * Convert a user-entered rupee string (optionally a quick-math expression) into
 * integer paise. Returns null when invalid.
 */
export function parseAmountToPaise(raw: string, allowMath = false): number | null {
  const result = parseAmount(raw, { allowMath });
  return result.ok ? result.paise : null;
}

/** Indian short month label, e.g. "2026-12" → "Dec". */
export function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

/** Text like "+12% vs last month" for stat tile deltas. */
export function deltaCopy(
  current: number,
  previous: number,
  format: (paise: number, opts?: { signed?: boolean }) => string,
): string {
  const pct = pctChange(current, previous);
  if (pct === null) {
    if (current === 0) return "No change vs last month";
    return `${format(current - previous, { signed: true })} vs last month`;
  }
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct}% vs last month`;
}

export function isISOMonth(value: string | undefined | null): value is string {
  return !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Group heading for a transaction date: Today, Yesterday, "19 Dec" (year added when needed). */
export function dateGroupLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return formatDayMonth(date, { year: date.slice(0, 4) !== today.slice(0, 4) });
}

/** Group rows by date, newest day first, preserving the incoming order within a day. */
export function groupTransactionsByDate<T extends { date: string }>(
  rows: T[],
  today: string,
): { date: string; label: string; rows: T[] }[] {
  const byDate = new Map<string, T[]>();
  for (const row of rows) {
    const list = byDate.get(row.date) ?? [];
    list.push(row);
    byDate.set(row.date, list);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, groupRows]) => ({
      date,
      label: dateGroupLabel(date, today),
      rows: groupRows,
    }));
}

/** True when net worth has data dated before the current month to compare against. */
export function hasNetWorthBaseline(
  earliestDataDate: string | null | undefined,
  today: string,
): boolean {
  if (!earliestDataDate || !isValidISODate(earliestDataDate) || !isValidISODate(today)) {
    return false;
  }
  return earliestDataDate.slice(0, 7) < today.slice(0, 7);
}

export type NetWorthDeltaTone = "positive" | "negative" | "muted";

export function netWorthDeltaTone(
  changePaise: number,
  hasBaseline: boolean,
): NetWorthDeltaTone {
  if (!hasBaseline) return "muted";
  if (changePaise > 0) return "positive";
  if (changePaise < 0) return "negative";
  return "muted";
}

/** Copy for the net worth movement; day-one accounts say they started this month. */
export function netWorthDeltaCopy(changePaise: number, hasBaseline: boolean): string {
  if (!hasBaseline) return "Started this month";
  if (changePaise === 0) return "No change vs last month";
  return `${changePaise > 0 ? "+" : "−"}${formatINR(Math.abs(changePaise))} vs last month`;
}
