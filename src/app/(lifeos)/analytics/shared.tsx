import { formatINR } from "@/lib/money";
import type { BucketKind } from "@/server/services/analytics";

export type DeltaTone = "positive" | "negative" | "muted";

const numberFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const decimalFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

export function fmtNum(value: number, decimals = 0): string {
  return decimals > 0 ? decimalFormat.format(value) : numberFormat.format(value);
}

export const NOT_ENOUGH_DATA = "Not enough data yet. Log a few days to see trends.";

export function fmtHours(minutes: number): string {
  if (!(minutes > 0)) return "0 h";
  if (minutes < 1) return "<1 min";
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${numberFormat.format(rounded)} min`;
  return `${decimalFormat.format(minutes / 60)} h`;
}

export function fmtHoursValue(hours: number): string {
  if (!(hours > 0)) return "0 h";
  if (hours < 1 / 60) return "<1 min";
  if (hours < 1) return `${numberFormat.format(Math.round(hours * 60))} min`;
  return `${decimalFormat.format(hours)} h`;
}

export function capitalize(value: string): string {
  if (!value) return value;
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export function bucketWord(bucket: BucketKind): string {
  if (bucket === "day") return "daily";
  if (bucket === "week") return "weekly";
  return "monthly";
}

export function deltaText(
  current: number,
  previous: number,
  options: {
    kind?: "count" | "hours" | "inr" | "xp";
    compare: boolean;
    previousShort: string;
    lowerIsBetter?: boolean;
  },
): { text: string | undefined; tone: DeltaTone } {
  const { kind = "count", compare, previousShort, lowerIsBetter = false } = options;
  if (!compare) return { text: undefined, tone: "muted" };
  if (current === 0 && previous === 0) return { text: undefined, tone: "muted" };
  const diff = current - previous;
  if (diff === 0) return { text: `No change vs ${previousShort}`, tone: "muted" };
  const better = lowerIsBetter ? diff < 0 : diff > 0;
  const tone: DeltaTone = better ? "positive" : "negative";
  if (previous === 0) {
    const abs = Math.abs(diff);
    let amount: string;
    if (kind === "inr") amount = formatINR(abs);
    else if (kind === "hours") amount = fmtHoursValue(abs / 60);
    else if (kind === "xp") amount = `${fmtNum(abs)} XP`;
    else amount = fmtNum(abs, abs < 10 ? 1 : 0);
    return {
      text: `${diff > 0 ? "+" : "−"}${amount} vs ${previousShort}`,
      tone,
    };
  }
  const pct = Math.round((diff / Math.abs(previous)) * 100);
  if (pct === 0) return { text: `No change vs ${previousShort}`, tone: "muted" };
  return {
    text: `${pct > 0 ? "+" : ""}${pct}% vs ${previousShort}`,
    tone,
  };
}

export function savingsRateDelta(
  current: number | null,
  previous: number | null,
  compare: boolean,
  previousShort: string,
): { text: string | undefined; tone: DeltaTone } {
  if (!compare) return { text: undefined, tone: "muted" };
  if (current == null) {
    return {
      text: previous == null ? "No income logged" : `Was ${previous}% ${previousShort}`,
      tone: "muted",
    };
  }
  if (previous == null) return { text: `No income ${previousShort}`, tone: "muted" };
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return { text: `Same as ${previousShort}`, tone: "muted" };
  return {
    text: `${diff > 0 ? "+" : ""}${diff} pp vs ${previousShort}`,
    tone: diff > 0 ? "positive" : "negative",
  };
}

/** Trailing rolling average over up to `windowSize` non-null observations. */
export function rollingAverage(values: (number | null)[], windowSize = 7): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  const window: number[] = [];
  let sum = 0;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value != null && Number.isFinite(value)) {
      window.push(value);
      sum += value;
      if (window.length > windowSize) {
        sum -= window.shift() as number;
      }
    }
    result[index] = window.length > 0 ? Math.round((sum / window.length) * 100) / 100 : null;
  }
  return result;
}

export function ordinalSuffix(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  if (n % 10 === 1) return `${n}st`;
  if (n % 10 === 2) return `${n}nd`;
  if (n % 10 === 3) return `${n}rd`;
  return `${n}th`;
}
