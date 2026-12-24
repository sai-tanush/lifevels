import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import {
  addDays,
  formatInTimeZone,
  startOfDayTimestamp,
  startOfISOWeek,
} from "@/lib/dates";
import { systemDb } from "@/server/system/client";
import {
  activityDaily,
  activityEvents,
  loginEvents,
  userPresence,
  users,
} from "@/server/system/schema";
import { flushActivity, IST_TIMEZONE } from "./record";

export type DailyCountPoint = { date: string; count: number };
export type SignInsPoint = { date: string; success: number; failed: number };
export type AreaCount = { area: string; count: number };
export type RetentionCell = {
  week: number;
  active: number;
  eligible: number;
  pct: number | null;
};
export type RetentionCohort = {
  cohortStart: string;
  size: number;
  cells: RetentionCell[];
};

export type ActivityAnalytics = {
  generatedAt: string;
  today: string;
  usage: { dau: number; wau: number; mau: number };
  signupsTrend: DailyCountPoint[];
  verifiedSplit: { verified: number; unverified: number; total: number };
  signInsPerDay: SignInsPoint[];
  topAreasThisWeek: AreaCount[];
  retention: { weeks: number; cohorts: RetentionCohort[] };
  deviceSplit: { desktop: number; mobile: number; total: number };
  peakHours: { grid: number[][]; max: number; total: number };
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_INDEX: Record<string, number> = Object.fromEntries(
  WEEKDAYS.map((label, index) => [label, index]),
);

const istParts = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TIMEZONE,
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

function istWeekdayHour(date: Date): { weekday: number; hour: number } | null {
  try {
    const parts = istParts.formatToParts(date);
    const weekdayLabel = parts.find((part) => part.type === "weekday")?.value ?? "";
    const hourValue = Number(parts.find((part) => part.type === "hour")?.value ?? NaN);
    const weekday = WEEKDAY_INDEX[weekdayLabel];
    if (weekday === undefined || !Number.isInteger(hourValue) || hourValue < 0 || hourValue > 23) {
      return null;
    }
    return { weekday, hour: hourValue };
  } catch {
    return null;
  }
}

function distinctActiveBetween(startDay: string, endDay: string): number {
  return (
    systemDb
      .select({ value: sql<number>`count(distinct ${activityDaily.userId})` })
      .from(activityDaily)
      .where(and(gte(activityDaily.day, startDay), lte(activityDaily.day, endDay)))
      .get()?.value ?? 0
  );
}

function dayRange(days: number, today: string): string[] {
  return Array.from({ length: days }, (_, index) => addDays(today, -(days - 1 - index)));
}

function signupsTrend(today: string): DailyCountPoint[] {
  const dates = dayRange(30, today);
  const counts = new Map(dates.map((date) => [date, 0]));
  const start = new Date(startOfDayTimestamp(dates[0], IST_TIMEZONE));
  const rows = systemDb
    .select({ createdAt: users.createdAt })
    .from(users)
    .where(gte(users.createdAt, start))
    .all();
  for (const row of rows) {
    const day = formatInTimeZone(row.createdAt, IST_TIMEZONE);
    if (counts.has(day)) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return dates.map((date) => ({ date, count: counts.get(date) ?? 0 }));
}

function verifiedSplit(): { verified: number; unverified: number; total: number } {
  const verified =
    systemDb
      .select({ value: sql<number>`count(*)` })
      .from(users)
      .where(isNotNull(users.emailVerifiedAt))
      .get()?.value ?? 0;
  const unverified =
    systemDb
      .select({ value: sql<number>`count(*)` })
      .from(users)
      .where(isNull(users.emailVerifiedAt))
      .get()?.value ?? 0;
  return { verified, unverified, total: verified + unverified };
}

function signInsPerDay(today: string): SignInsPoint[] {
  const dates = dayRange(14, today);
  const byDay = new Map(dates.map((date) => [date, { success: 0, failed: 0 }]));
  const start = new Date(startOfDayTimestamp(dates[0], IST_TIMEZONE));
  const rows = systemDb
    .select({ createdAt: loginEvents.createdAt, success: loginEvents.success })
    .from(loginEvents)
    .where(gte(loginEvents.createdAt, start))
    .all();
  for (const row of rows) {
    const day = formatInTimeZone(row.createdAt, IST_TIMEZONE);
    const bucket = byDay.get(day);
    if (!bucket) continue;
    if (row.success) bucket.success += 1;
    else bucket.failed += 1;
  }
  return dates.map((date) => ({
    date,
    success: byDay.get(date)?.success ?? 0,
    failed: byDay.get(date)?.failed ?? 0,
  }));
}

function topAreasThisWeek(today: string): AreaCount[] {
  const weekStart = startOfISOWeek(today);
  const total = sql<number>`coalesce(sum(${activityDaily.count}), 0)`;
  const rows = systemDb
    .select({ area: activityDaily.area, count: total })
    .from(activityDaily)
    .where(and(gte(activityDaily.day, weekStart), lte(activityDaily.day, today)))
    .groupBy(activityDaily.area)
    .orderBy(desc(total))
    .limit(6)
    .all();
  return rows.map((row) => ({ area: row.area, count: Number(row.count) || 0 }));
}

function retentionCohorts(today: string, weeks = 4): RetentionCohort[] {
  const currentWeekStart = startOfISOWeek(today);
  const cohortStarts = Array.from({ length: weeks }, (_, index) =>
    addDays(currentWeekStart, -(weeks - 1 - index) * 7),
  );
  const cohortIndexByUser = new Map<string, number>();
  const cohortUsers: string[][] = cohortStarts.map(() => []);
  const oldestStart = cohortStarts[0];
  const start = new Date(startOfDayTimestamp(oldestStart, IST_TIMEZONE));
  const userRows = systemDb
    .select({ id: users.id, createdAt: users.createdAt })
    .from(users)
    .where(gte(users.createdAt, start))
    .all();
  for (const row of userRows) {
    const signupDay = formatInTimeZone(row.createdAt, IST_TIMEZONE);
    const index = cohortStarts.findIndex((cohortStart) => {
      const end = addDays(cohortStart, 6);
      return signupDay >= cohortStart && signupDay <= end;
    });
    if (index < 0) continue;
    cohortIndexByUser.set(row.id, index);
    cohortUsers[index].push(row.id);
  }

  const activityRows = systemDb
    .select({ userId: activityDaily.userId, day: activityDaily.day })
    .from(activityDaily)
    .where(and(gte(activityDaily.day, oldestStart), lte(activityDaily.day, today)))
    .all();
  const activeDays = new Map<string, string[]>();
  for (const row of activityRows) {
    if (!cohortIndexByUser.has(row.userId)) continue;
    const list = activeDays.get(row.userId);
    if (list) list.push(row.day);
    else activeDays.set(row.userId, [row.day]);
  }

  return cohortStarts.map((cohortStart, cohortIndex) => {
    const members = cohortUsers[cohortIndex];
    const size = members.length;
    const cells: RetentionCell[] = [];
    for (let week = 0; week < weeks; week += 1) {
      const weekStart = addDays(cohortStart, week * 7);
      if (weekStart > today) {
        cells.push({ week, active: 0, eligible: 0, pct: null });
        continue;
      }
      const weekEnd = addDays(weekStart, 6);
      const cappedEnd = weekEnd > today ? today : weekEnd;
      let active = 0;
      for (const userId of members) {
        const days = activeDays.get(userId);
        if (!days) continue;
        if (days.some((day) => day >= weekStart && day <= cappedEnd)) active += 1;
      }
      cells.push({
        week,
        active,
        eligible: size,
        pct: size > 0 ? Math.round((active / size) * 100) : null,
      });
    }
    return { cohortStart, size, cells };
  });
}

function deviceSplit(): { desktop: number; mobile: number; total: number } {
  const rows = systemDb
    .select({ device: userPresence.device, count: sql<number>`count(*)` })
    .from(userPresence)
    .innerJoin(users, eq(users.id, userPresence.userId))
    .where(eq(users.status, "active"))
    .groupBy(userPresence.device)
    .all();
  let desktop = 0;
  let mobile = 0;
  for (const row of rows) {
    const value = Number(row.count) || 0;
    if (row.device === "mobile") mobile += value;
    else desktop += value;
  }
  return { desktop, mobile, total: desktop + mobile };
}

function peakHours(today: string): { grid: number[][]; max: number; total: number } {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const startDay = addDays(today, -27);
  const start = new Date(startOfDayTimestamp(startDay, IST_TIMEZONE));
  const rows = systemDb
    .select({ createdAt: activityEvents.createdAt })
    .from(activityEvents)
    .where(gte(activityEvents.createdAt, start))
    .all();
  let total = 0;
  let max = 0;
  for (const row of rows) {
    const bucket = istWeekdayHour(row.createdAt);
    if (!bucket) continue;
    grid[bucket.weekday][bucket.hour] += 1;
    total += 1;
    const value = grid[bucket.weekday][bucket.hour];
    if (value > max) max = value;
  }
  return { grid, max, total };
}

/** Overview analytics: all metadata from the system database, IST calendar days. */
export function getActivityAnalytics(now: Date = new Date()): ActivityAnalytics {
  flushActivity(now.getTime());
  const today = formatInTimeZone(now, IST_TIMEZONE);
  const dau = distinctActiveBetween(today, today);
  const wau = distinctActiveBetween(addDays(today, -6), today);
  const mau = distinctActiveBetween(addDays(today, -29), today);
  return {
    generatedAt: now.toISOString(),
    today,
    usage: { dau, wau, mau },
    signupsTrend: signupsTrend(today),
    verifiedSplit: verifiedSplit(),
    signInsPerDay: signInsPerDay(today),
    topAreasThisWeek: topAreasThisWeek(today),
    retention: { weeks: 4, cohorts: retentionCohorts(today, 4) },
    deviceSplit: deviceSplit(),
    peakHours: peakHours(today),
  };
}

export type UserUsageResult = {
  userId: string;
  from: string;
  to: string;
  days: number;
  byArea: AreaCount[];
  total: number;
};

/** Chosen user's activity counts for the last 30 IST days, grouped by area. */
export function getUserUsage(userId: string, now: Date = new Date()): UserUsageResult {
  flushActivity(now.getTime());
  const to = formatInTimeZone(now, IST_TIMEZONE);
  const from = addDays(to, -29);
  const totalExpr = sql<number>`coalesce(sum(${activityDaily.count}), 0)`;
  const rows = systemDb
    .select({ area: activityDaily.area, count: totalExpr })
    .from(activityDaily)
    .where(
      and(
        eq(activityDaily.userId, userId),
        gte(activityDaily.day, from),
        lte(activityDaily.day, to),
      ),
    )
    .groupBy(activityDaily.area)
    .orderBy(desc(totalExpr))
    .all();
  const areaCounts = rows.map((row) => ({ area: row.area, count: Number(row.count) || 0 }));
  const total = areaCounts.reduce((sum, row) => sum + row.count, 0);
  return { userId, from, to, days: 30, byArea: areaCounts, total };
}
