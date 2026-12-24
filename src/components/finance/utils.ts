import { addDays, formatDayMonth, isValidISODate } from "@/lib/dates";
import { formatINR, parseRupeesToPaise } from "@/lib/money";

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
  if (cleaned.startsWith(".")) cleaned = `0${cleaned}`;
  return cleaned;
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

/** Allowed characters in a money input, optionally permitting + - * / ( ) for quick math. */
export function sanitizeMoneyInput(raw: string, allowMath = false): string {
  const stripped = raw.replace(/[₹,\s]/g, "");
  if (!allowMath) return sanitizeAmountInput(stripped);
  let cleaned = stripped.replace(/[^\d.+\-*/()]/g, "");
  cleaned = cleaned.replace(/\d+(\.\d*)?/g, (token) => {
    const [integerPart, ...decimalParts] = token.split(".");
    const trimmed = integerPart.replace(/^0+(?=\d)/, "") || "0";
    if (decimalParts.length === 0) return trimmed;
    return `${trimmed}.${decimalParts.join("").slice(0, 2)}`;
  });
  if (cleaned.length > 48) cleaned = cleaned.slice(0, 48);
  return cleaned;
}

/** True when the input looks like a quick-math expression rather than a plain amount. */
export function hasMathExpression(raw: string): boolean {
  return /[+\-*/()]/.test(raw.replace(/^[+-]/, ""));
}

/**
 * Safely evaluate simple rupee arithmetic ("120+80" → 200). Supports + - * /,
 * decimals and parentheses. Returns null for invalid or incomplete input.
 */
export function evaluateMoneyExpression(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, "");
  if (!cleaned || !/^[\d.+\-*/()]+$/.test(cleaned)) return null;
  if (cleaned.length > 48) return null;
  let index = 0;

  const peek = () => cleaned[index];

  function parseExpression(): number {
    let value = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const operator = cleaned[index++];
      const right = parseTerm();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseTerm(): number {
    let value = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const operator = cleaned[index++];
      const right = parseFactor();
      if (operator === "*") {
        value *= right;
      } else {
        if (right === 0) throw new Error("division by zero");
        value /= right;
      }
    }
    return value;
  }

  function parseFactor(): number {
    if (peek() === "+") {
      index += 1;
      return parseFactor();
    }
    if (peek() === "-") {
      index += 1;
      return -parseFactor();
    }
    if (peek() === "(") {
      index += 1;
      const value = parseExpression();
      if (peek() !== ")") throw new Error("unbalanced");
      index += 1;
      return value;
    }
    return parseNumber();
  }

  function parseNumber(): number {
    const start = index;
    while (index < cleaned.length && /[\d.]/.test(cleaned[index])) index += 1;
    const token = cleaned.slice(start, index);
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(token)) throw new Error("number expected");
    const value = Number(token);
    if (!Number.isFinite(value)) throw new Error("not finite");
    return value;
  }

  try {
    const value = parseExpression();
    if (index !== cleaned.length || !Number.isFinite(value)) return null;
    return Math.round(value * 1_000_000) / 1_000_000;
  } catch {
    return null;
  }
}

/**
 * Convert a user-entered rupee string (optionally a quick-math expression) into
 * integer paise. Returns null when invalid.
 */
export function parseAmountToPaise(raw: string, allowMath = false): number | null {
  if (!raw.trim()) return null;
  if (!allowMath) return parseRupeesToPaise(raw);
  const value = evaluateMoneyExpression(raw);
  if (value === null) return null;
  return Math.round(value * 100);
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
