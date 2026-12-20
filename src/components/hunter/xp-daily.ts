import { DEFAULT_TIMEZONE, formatInTimeZone } from "@/lib/dates";

export type XpEventLike = {
  ts: Date | number;
  xp: number;
};

export type DailyXpTotal = {
  date: string;
  xp: number;
};

/**
 * Sums XP events into one total per calendar day in the given timezone
 * (Asia/Kolkata by default). Returns days in ascending date order.
 */
export function aggregateXpByDay(
  events: readonly XpEventLike[],
  options: { timezone?: string; throughDate?: string } = {},
): DailyXpTotal[] {
  const { timezone = DEFAULT_TIMEZONE, throughDate } = options;
  const byDate = new Map<string, number>();
  for (const event of events) {
    if (!Number.isFinite(event.xp)) continue;
    const instant = event.ts instanceof Date ? event.ts : new Date(event.ts);
    if (Number.isNaN(instant.getTime())) continue;
    const date = formatInTimeZone(instant, timezone);
    if (throughDate && date > throughDate) continue;
    byDate.set(date, (byDate.get(date) ?? 0) + event.xp);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, xp]) => ({ date, xp }));
}

/**
 * Defensive guarantee for chart data: if a series ever contains more than one
 * point for the same date, collapse them into a single point with summed XP.
 * Keeps first-seen order so running totals and levels stay aligned to the input.
 */
export function mergeDailyXpPoints<T extends { date: string; xp: number }>(
  points: readonly T[],
): T[] {
  const byDate = new Map<string, T>();
  for (const point of points) {
    const existing = byDate.get(point.date);
    byDate.set(point.date, existing ? { ...point, xp: existing.xp + point.xp } : point);
  }
  return [...byDate.values()];
}
