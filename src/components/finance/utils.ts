import { addDays } from "@/lib/dates";

export const ACCOUNTS = ["Cash", "UPI", "Card", "Bank"] as const;
export type AccountName = (typeof ACCOUNTS)[number];

/** Format integer paise as a plain rupee string suitable for an input field. */
export function paiseToInput(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

/** Strip non-numeric characters while typing a rupee amount (digits + one dot, max 2 decimals). */
export function sanitizeAmountInput(raw: string): string {
  let cleaned = raw.replace(/[^\d.]/g, "");
  const dotIndex = cleaned.indexOf(".");
  if (dotIndex !== -1) {
    cleaned =
      cleaned.slice(0, dotIndex + 1) +
      cleaned
        .slice(dotIndex + 1)
        .replace(/\./g, "")
        .slice(0, 2);
  }
  cleaned = cleaned.replace(/^0+(?=\d)/, "");
  if (cleaned.length > 12) cleaned = cleaned.slice(0, 12);
  return cleaned;
}

/** Indian short month label, e.g. "2026-12" → "Dec". */
export function shortMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "short" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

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

export function isISODate(value: string | undefined | null): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Group heading for a transaction date: Today, Yesterday, "19 Dec" (year added when needed). */
export function dateGroupLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  const [year, month, day] = date.split("-").map(Number);
  const includeYear = date.slice(0, 4) !== today.slice(0, 4);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: includeYear ? "numeric" : undefined,
  })
    .format(new Date(Date.UTC(year, month - 1, day)))
    .replace(".", "");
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
