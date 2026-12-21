import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import type { AreaColor } from "@/lib/area-colors";
import {
  addDays,
  addMonthsToMonth,
  daysInMonth,
  diffDays,
  monthKeyPeriod,
  startOfISOWeek,
  yearOf,
} from "@/lib/dates";
import { getDb } from "@/server/db/context";
import {
  areas,
  trackerLogs,
  trackers,
  type Tracker,
  type TrackerLog,
  type TrackerLogMeta,
} from "@/server/db/schema";

export type TrackerWithArea = Tracker & {
  areaName: string | null;
  areaColor: AreaColor | null;
};

export type HeatDatum = { date: string; value: number };

export type StreakUnit = "day" | "week" | "month";

export type TrackerSummary = TrackerWithArea & {
  weekTotal: number;
  weekTarget: number | null;
  weekPercent: number;
  currentStreak: number;
  bestStreak: number;
  streakUnit: StreakUnit;
  loggedToday: boolean;
  todayTotal: number;
  mini: HeatDatum[];
  lastLogDate: string | null;
};

export type TrackerMonthTotal = { month: number; label: string; value: number };

export type BadmintonStats = {
  sessions: number;
  totalMinutes: number;
  matchesPlayed: number;
  matchesWon: number;
  winRate: number | null;
  avgIntensity: number | null;
};

export type TrackerDetail = {
  tracker: TrackerWithArea;
  logs: TrackerLog[];
  streaks: { current: number; best: number; unit: StreakUnit };
  period: {
    start: string;
    end: string;
    label: string;
    total: number;
    target: number | null;
    completionPct: number | null;
  };
  year: number;
  yearData: HeatDatum[];
  yearTotal: number;
  yearActiveDays: number;
  monthly: TrackerMonthTotal[];
  badminton: BadmintonStats | null;
};

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function isBadmintonTracker(tracker: Pick<Tracker, "name">): boolean {
  return /badminton/i.test(tracker.name);
}

export function trackerKindLabel(kind: Tracker["kind"]): string {
  switch (kind) {
    case "bool":
      return "Done";
    case "count":
      return "Count";
    case "duration":
      return "Duration";
    default:
      return "Number";
  }
}

export function trackerPeriodLabel(period: Tracker["targetPeriod"]): string {
  switch (period) {
    case "day":
      return "day";
    case "month":
      return "month";
    default:
      return "week";
  }
}

/** Target converted to a weekly equivalent so the index can compare this week's total. */
export function weeklyTarget(
  tracker: Pick<Tracker, "targetValue" | "targetPeriod">,
  today: string,
): number | null {
  if (tracker.targetValue == null || !(tracker.targetValue > 0)) return null;
  if (tracker.targetPeriod === "day") return tracker.targetValue * 7;
  if (tracker.targetPeriod === "week") return tracker.targetValue;
  const [year, month] = today.split("-").map(Number);
  return (tracker.targetValue * 7) / daysInMonth(year, month);
}

export function currentTargetPeriod(
  tracker: Pick<Tracker, "targetPeriod">,
  today: string,
): { start: string; end: string; label: string } {
  if (tracker.targetPeriod === "day") return { start: today, end: today, label: "today" };
  if (tracker.targetPeriod === "week") {
    const start = startOfISOWeek(today);
    return { start, end: addDays(start, 6), label: "this week" };
  }
  const { start, end } = monthKeyPeriod(today.slice(0, 7));
  return { start, end, label: "this month" };
}

export function computeStreaks(dates: string[], today: string): { current: number; best: number } {
  const unique = Array.from(new Set(dates)).sort();
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of unique) {
    if (previous && diffDays(date, previous) === 1) run += 1;
    else run = 1;
    if (run > best) best = run;
    previous = date;
  }

  const set = new Set(unique);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  return { current, best };
}

export function streakUnitFor(tracker: Pick<Tracker, "targetValue" | "targetPeriod">): StreakUnit {
  if (tracker.targetValue != null && tracker.targetValue > 0 && tracker.targetPeriod !== "day") {
    return tracker.targetPeriod;
  }
  return "day";
}

export function streakUnitLabel(unit: StreakUnit, count: number): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

function isNextMonth(previous: string, next: string): boolean {
  const [prevYear, prevMonth] = previous.split("-").map(Number);
  const [nextYear, nextMonth] = next.split("-").map(Number);
  return nextYear * 12 + nextMonth === prevYear * 12 + prevMonth + 1;
}

/**
 * Streaks honour the tracker's target period:
 * - day: consecutive days with an entry
 * - week/month: consecutive weeks/months whose total met the target
 */
export function computeTrackerStreaks(
  logs: Pick<TrackerLog, "date" | "value">[],
  tracker: Pick<Tracker, "targetValue" | "targetPeriod">,
  today: string,
): { current: number; best: number; unit: StreakUnit } {
  const unit = streakUnitFor(tracker);
  if (unit === "day") {
    const dates = logs.filter((log) => log.value > 0).map((log) => log.date);
    const result = computeStreaks(dates, today);
    return { ...result, unit };
  }

  const target = tracker.targetValue ?? 0;
  const totals = new Map<string, number>();
  for (const log of logs) {
    if (!(log.value > 0)) continue;
    const key = unit === "week" ? startOfISOWeek(log.date) : log.date.slice(0, 7);
    totals.set(key, (totals.get(key) ?? 0) + log.value);
  }
  const met = new Set<string>();
  for (const [key, total] of totals) {
    if (total >= target - 1e-9) met.add(key);
  }

  const keys = [...met].sort();
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const key of keys) {
    const consecutive =
      previous != null &&
      (unit === "week" ? diffDays(key, previous) === 7 : isNextMonth(previous, key));
    run = consecutive ? run + 1 : 1;
    if (run > best) best = run;
    previous = key;
  }

  const stepBack = (key: string): string =>
    unit === "week"
      ? addDays(key, -7)
      : addMonthsToMonth(key as Parameters<typeof addMonthsToMonth>[0], -1);
  const currentKey = unit === "week" ? startOfISOWeek(today) : today.slice(0, 7);
  let cursor = met.has(currentKey) ? currentKey : stepBack(currentKey);
  let current = 0;
  while (met.has(cursor)) {
    current += 1;
    cursor = stepBack(cursor);
  }
  return { current, best, unit };
}

function sumRange(logs: Pick<TrackerLog, "date" | "value">[], start: string, end: string): number {
  let total = 0;
  for (const log of logs) {
    if (log.date >= start && log.date <= end) total += log.value;
  }
  return total;
}

function groupLogsByTracker(logs: TrackerLog[]): Map<string, TrackerLog[]> {
  const map = new Map<string, TrackerLog[]>();
  for (const log of logs) {
    const list = map.get(log.trackerId);
    if (list) list.push(log);
    else map.set(log.trackerId, [log]);
  }
  return map;
}

async function selectTrackersWithArea(whereId?: string): Promise<TrackerWithArea[]> {
  const db = await getDb();
  const base = db
    .select({
      tracker: trackers,
      areaName: areas.name,
      areaColor: areas.color,
    })
    .from(trackers)
    .leftJoin(areas, eq(trackers.areaId, areas.id));
  const rows = whereId
    ? await base.where(eq(trackers.id, whereId)).limit(1)
    : await base.orderBy(asc(trackers.sortOrder), asc(trackers.name));
  return rows.map((row) => ({
    ...row.tracker,
    areaName: row.areaName ?? null,
    areaColor: (row.areaColor ?? null) as AreaColor | null,
  }));
}

export async function listTrackersWithArea(): Promise<TrackerWithArea[]> {
  return selectTrackersWithArea();
}

export async function getTrackerWithArea(id: string): Promise<TrackerWithArea | null> {
  const rows = await selectTrackersWithArea(id);
  return rows[0] ?? null;
}

export async function listTrackerLogs(trackerId: string): Promise<TrackerLog[]> {
  const db = await getDb();
  return db
    .select()
    .from(trackerLogs)
    .where(eq(trackerLogs.trackerId, trackerId))
    .orderBy(desc(trackerLogs.date), desc(trackerLogs.createdAt));
}

export async function getTrackersOverview(today: string): Promise<TrackerSummary[]> {
  const db = await getDb();
  const trackerRows = await listTrackersWithArea();
  if (trackerRows.length === 0) return [];
  const allLogs = await db.select().from(trackerLogs).orderBy(asc(trackerLogs.date));
  const grouped = groupLogsByTracker(allLogs);
  const weekStart = startOfISOWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const miniStart = addDays(weekStart, -11 * 7);

  return trackerRows.map((tracker) => {
    const logs = grouped.get(tracker.id) ?? [];
    const weekTotal = sumRange(logs, weekStart, weekEnd);
    const target = weeklyTarget(tracker, today);
    const dates = logs.map((log) => log.date);
    const streaks = computeTrackerStreaks(logs, tracker, today);
    const todayLogs = logs.filter((log) => log.date === today);
    const todayTotal = todayLogs.reduce((total, log) => total + log.value, 0);
    const miniMap = new Map<string, number>();
    for (const log of logs) {
      if (log.date < miniStart || log.date > weekEnd) continue;
      if (!(log.value > 0)) continue;
      miniMap.set(log.date, (miniMap.get(log.date) ?? 0) + log.value);
    }
    const mini = Array.from(miniMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value }));
    return {
      ...tracker,
      weekTotal,
      weekTarget: target,
      weekPercent: target ? Math.min(100, (weekTotal / target) * 100) : 0,
      currentStreak: streaks.current,
      bestStreak: streaks.best,
      streakUnit: streaks.unit,
      loggedToday: todayLogs.length > 0,
      todayTotal,
      mini,
      lastLogDate: dates.length > 0 ? dates[dates.length - 1] : null,
    };
  });
}

function computeBadmintonStats(logs: TrackerLog[]): BadmintonStats {
  let totalMinutes = 0;
  let matchesPlayed = 0;
  let matchesWon = 0;
  let intensitySum = 0;
  let intensityCount = 0;
  for (const log of logs) {
    totalMinutes += log.value;
    const meta = (log.meta ?? {}) as TrackerLogMeta;
    if (typeof meta.matchesPlayed === "number" && meta.matchesPlayed > 0) {
      matchesPlayed += meta.matchesPlayed;
      if (typeof meta.matchesWon === "number") matchesWon += meta.matchesWon;
    }
    if (typeof meta.intensity === "number" && meta.intensity > 0) {
      intensitySum += meta.intensity;
      intensityCount += 1;
    }
  }
  return {
    sessions: logs.length,
    totalMinutes,
    matchesPlayed,
    matchesWon,
    winRate: matchesPlayed > 0 ? Math.round((matchesWon / matchesPlayed) * 100) : null,
    avgIntensity: intensityCount > 0 ? Math.round((intensitySum / intensityCount) * 10) / 10 : null,
  };
}

export async function getTrackerDetail(
  id: string,
  year: number,
  today: string,
): Promise<TrackerDetail | null> {
  const tracker = await getTrackerWithArea(id);
  if (!tracker) return null;
  const logs = await listTrackerLogs(id);

  const yearAgg = new Map<string, number>();
  const monthlyValues = new Array<number>(12).fill(0);
  for (const log of logs) {
    if (yearOf(log.date) !== year) continue;
    if (!(log.value > 0)) continue;
    yearAgg.set(log.date, (yearAgg.get(log.date) ?? 0) + log.value);
  }
  for (const [date, value] of yearAgg) {
    const monthIndex = Number(date.slice(5, 7)) - 1;
    monthlyValues[monthIndex] += value;
  }
  const yearData = Array.from(yearAgg.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));

  const period = currentTargetPeriod(tracker, today);
  const periodTotal = sumRange(logs, period.start, period.end);
  const target = tracker.targetValue;
  const completionPct =
    target != null && target > 0 ? Math.round((periodTotal / target) * 100) : null;

  const streaks = computeTrackerStreaks(logs, tracker, today);

  const monthly: TrackerMonthTotal[] = monthlyValues.map((value, index) => ({
    month: index + 1,
    label: MONTH_LABELS[index],
    value,
  }));

  return {
    tracker,
    logs,
    streaks,
    period: {
      ...period,
      total: periodTotal,
      target: target ?? null,
      completionPct,
    },
    year,
    yearData,
    yearTotal: yearData.reduce((total, item) => total + item.value, 0),
    yearActiveDays: yearData.length,
    monthly,
    badminton: isBadmintonTracker(tracker) ? computeBadmintonStats(logs) : null,
  };
}

export async function listTrackerLogDates(trackerId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ date: trackerLogs.date })
    .from(trackerLogs)
    .where(eq(trackerLogs.trackerId, trackerId));
  return Array.from(new Set(rows.map((row) => row.date))).sort();
}

export async function listTrackerLogsInRange(
  trackerId: string,
  start: string,
  end: string,
): Promise<TrackerLog[]> {
  const db = await getDb();
  return db
    .select()
    .from(trackerLogs)
    .where(
      and(
        eq(trackerLogs.trackerId, trackerId),
        gte(trackerLogs.date, start),
        lte(trackerLogs.date, end),
      ),
    )
    .orderBy(asc(trackerLogs.date));
}
