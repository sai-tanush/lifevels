import {
  addDays,
  DEFAULT_TIMEZONE,
  formatInTimeZone,
  isoWeekNumber,
  startOfISOWeek,
} from "@/lib/dates";
import { levelProgress } from "@/server/gamification/curve";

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

export type WeeklyXpPoint = {
  /** Monday of the ISO week (YYYY-MM-DD). */
  weekStart: string;
  /** Sunday of the ISO week (YYYY-MM-DD). */
  weekEnd: string;
  /** ISO 8601 week number. */
  week: number;
  /** Short axis label, e.g. "W48". */
  label: string;
  xp: number;
  sessions: number;
  /** Running all-time XP through the end of the week. */
  total: number;
  /** Level at the end of the week. */
  level: number;
  levelUp: boolean;
  levelsGained: number;
};

/**
 * Buckets XP events into the last `weeks` ISO weeks (Monday–Sunday), ending with
 * the week containing `today`. Every week is present, zero-filled, in ascending
 * order, with the running total/level carried in from all earlier history.
 */
export function aggregateXpByWeek(
  events: readonly XpEventLike[],
  options: {
    today: string;
    weeks?: number;
    timezone?: string;
    sessionDates?: readonly string[];
  },
): WeeklyXpPoint[] {
  const {
    today,
    weeks = 12,
    timezone = DEFAULT_TIMEZONE,
    sessionDates = [],
  } = options;
  const daily = aggregateXpByDay(events, { timezone, throughDate: today });
  if (daily.length === 0) return [];

  const weekCount = Math.max(1, Math.floor(weeks));
  const currentWeekStart = startOfISOWeek(today);
  const windowStart = addDays(currentWeekStart, -(weekCount - 1) * 7);
  const currentWeekEnd = addDays(currentWeekStart, 6);

  let running = 0;
  const xpByWeek = new Map<string, number>();
  for (const day of daily) {
    if (day.date < windowStart) {
      running += day.xp;
    } else if (day.date <= currentWeekEnd) {
      const key = startOfISOWeek(day.date);
      xpByWeek.set(key, (xpByWeek.get(key) ?? 0) + day.xp);
    }
  }

  const sessionsByWeek = new Map<string, number>();
  for (const date of sessionDates) {
    if (date < windowStart || date > today) continue;
    const key = startOfISOWeek(date);
    sessionsByWeek.set(key, (sessionsByWeek.get(key) ?? 0) + 1);
  }

  let previousLevel = levelProgress(running).level;
  const points: WeeklyXpPoint[] = [];
  for (let index = 0; index < weekCount; index += 1) {
    const weekStart = addDays(windowStart, index * 7);
    const weekEnd = addDays(weekStart, 6);
    const xp = xpByWeek.get(weekStart) ?? 0;
    running += xp;
    const level = levelProgress(running).level;
    const levelsGained = Math.max(0, level - previousLevel);
    const week = isoWeekNumber(weekStart);
    points.push({
      weekStart,
      weekEnd,
      week,
      label: `W${String(week).padStart(2, "0")}`,
      xp,
      sessions: sessionsByWeek.get(weekStart) ?? 0,
      total: running,
      level,
      levelUp: levelsGained > 0,
      levelsGained,
    });
    previousLevel = level;
  }
  return points;
}
