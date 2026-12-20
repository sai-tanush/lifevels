import { addDays, diffDays, isValidISODate } from "@/lib/dates";

export type StreakInfo = {
  /** Consecutive days up to today (today itself may still be pending). */
  current: number;
  /** Longest run of consecutive days. */
  best: number;
  last: string | null;
  activeToday: boolean;
};

/**
 * Shared streak calculator for trackers and the gym.
 * Dates are "YYYY-MM-DD" activity days. A streak stays alive during the
 * current day even if today has no activity yet; it breaks once a full day
 * has been skipped.
 */
export function computeStreak(dates: Iterable<string>, today: string): StreakInfo {
  const unique = [...new Set(Array.from(dates).filter((date) => isValidISODate(date)))].sort();
  if (unique.length === 0) return { current: 0, best: 0, last: null, activeToday: false };

  let best = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i += 1) {
    if (diffDays(unique[i], unique[i - 1]) === 1) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 1;
    }
  }

  const set = new Set(unique);
  const last = unique[unique.length - 1];
  const activeToday = set.has(today);
  let current = 0;
  const gap = diffDays(today, last);
  if (gap === 0 || gap === 1) {
    let cursor = last;
    while (set.has(cursor)) {
      current += 1;
      cursor = addDays(cursor, -1);
    }
  }

  return { current, best: Math.max(best, current), last, activeToday };
}

/** Consecutive ISO-week streak from week-start dates. */
export function computeWeekStreak(weekStarts: Iterable<string>, currentWeekStart: string): number {
  const set = new Set(Array.from(weekStarts));
  let cursor = set.has(currentWeekStart) ? currentWeekStart : addDays(currentWeekStart, -7);
  if (!set.has(cursor)) return 0;
  let count = 0;
  while (set.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -7);
  }
  return count;
}
