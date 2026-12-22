import { and, eq, gte, isNotNull, lt, lte, or, sql } from "drizzle-orm";
import { areaColorVar, type AreaColor } from "@/lib/area-colors";
import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import {
  addDays,
  addMonthsToMonth,
  diffDays,
  formatDate,
  formatDayMonth,
  formatMonth,
  formatMonthShort,
  isValidISODate,
  monthKeyPeriod,
  monthPeriod,
  parseISODate,
  quarterOf,
  quarterPeriod,
  startOfDayTimestamp,
  startOfISOWeek,
  toISOMonth,
  todayISO,
  yearOf,
  yearPeriod,
  yearProgress,
  type ISODate,
  type ISOMonth,
  type Period,
} from "@/lib/dates";
import { levelFromXp } from "@/lib/xp";
import { getDb } from "@/server/db/context";
import {
  bodyMetrics,
  dailyEntries,
  exercises,
  learningItems,
  learningSessions,
  personalRecords,
  quests,
  savingsEntries,
  tasks,
  trackerLogs,
  trackers,
  transactions,
  wins,
  workoutSets,
  workouts,
  xpEvents,
  type Goal,
  type GoalLevel,
} from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { BODY_METRIC_FIELDS, buildWeightSeries, getBodyTargets, listBodyMetrics } from "./body";
import {
  getBudgetVsActual,
  getCategoryBreakdown,
  getMonthlyTotals,
  getSavingsCurve,
  type BudgetVsActualRow,
  type CategoryBreakdownRow,
} from "./finance";
import { getPlanningSnapshot, type PlanningSnapshot } from "./goals";
import { listLearningFields } from "./learning";
import {
  computeTrackerStreaks,
  isScreenTimeTracker,
  isTargetMet,
  listTrackersWithArea,
  normalizeTargetDirection,
  type StreakUnit,
} from "./trackers";

/* -------------------------------------------------------------------------- */
/* Range + buckets                                                            */
/* -------------------------------------------------------------------------- */

export const ANALYTICS_RANGES = ["week", "month", "quarter", "year", "custom"] as const;
export type AnalyticsRangeKey = (typeof ANALYTICS_RANGES)[number];

export const ANALYTICS_TABS = [
  "overview",
  "goals",
  "habits",
  "body",
  "learning",
  "finance",
  "gym",
  "mood",
] as const;
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];

export type AnalyticsSearchParams = {
  range?: string;
  from?: string;
  to?: string;
  tab?: string;
  compare?: string;
};

export type BucketKind = "day" | "week" | "month";

export type AnalyticsRange = {
  key: AnalyticsRangeKey;
  label: string;
  start: ISODate;
  end: ISODate;
  days: number;
  /** Percent of the period elapsed as of today (0–100). */
  elapsedPct: number;
  previous: Period;
  previousLabel: string;
  previousShort: string;
  bucket: BucketKind;
  compare: boolean;
  today: ISODate;
  year: number;
};

type Bucket = {
  key: string;
  label: string;
  full: string;
  start: ISODate;
  end: ISODate;
};

const IST_DATE_SQL = "+330 minutes";

function istDate(column: unknown) {
  return sql<string>`strftime('%Y-%m-%d', ${column} / 1000, 'unixepoch', '${sql.raw(IST_DATE_SQL)}')`;
}

export function parseAnalyticsTab(value: string | undefined): AnalyticsTab {
  return ANALYTICS_TABS.includes(value as AnalyticsTab) ? (value as AnalyticsTab) : "overview";
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function previousCalendarPeriod(key: Exclude<AnalyticsRangeKey, "custom">, start: ISODate): Period {
  if (key === "week") return { start: addDays(start, -7), end: addDays(start, -1) };
  if (key === "month") {
    const prev = addMonthsToMonth(start.slice(0, 7), -1);
    return monthKeyPeriod(prev);
  }
  if (key === "quarter") {
    const year = yearOf(start);
    const quarter = quarterOf(start);
    if (quarter === 1) return quarterPeriod(year - 1, 4);
    return quarterPeriod(year, (quarter - 1) as 1 | 2 | 3 | 4);
  }
  return yearPeriod(yearOf(start) - 1);
}

export function resolveAnalyticsRange(
  params: AnalyticsSearchParams,
  today: ISODate,
): AnalyticsRange {
  let key: AnalyticsRangeKey = ANALYTICS_RANGES.includes(params.range as AnalyticsRangeKey)
    ? (params.range as AnalyticsRangeKey)
    : "year";
  const year = yearOf(today);
  let start: ISODate;
  let end: ISODate;
  let label: string;
  let previousLabel: string;
  let previousShort: string;
  let previous: Period;

  if (key === "custom") {
    const fromValid = params.from && isValidISODate(params.from) ? params.from : null;
    const toValid = params.to && isValidISODate(params.to) ? params.to : null;
    if (fromValid && toValid && fromValid <= toValid) {
      start = fromValid;
      end = toValid;
      const span = diffDays(end, start);
      if (span > 730) start = addDays(end, -730);
      label = start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;
      const days = diffDays(end, start) + 1;
      previous = { start: addDays(start, -days), end: addDays(start, -1) };
      previousLabel = "previous period";
      previousShort = "prev period";
    } else {
      key = "year";
      const period = yearPeriod(year);
      start = period.start;
      end = period.end;
      label = String(year);
      previous = previousCalendarPeriod("year", start);
      previousLabel = "previous year";
      previousShort = "last year";
    }
  } else if (key === "week") {
    start = startOfISOWeek(today);
    end = addDays(start, 6);
    label = `Week of ${formatDate(start)}`;
    previous = previousCalendarPeriod("week", start);
    previousLabel = "previous week";
    previousShort = "last week";
  } else if (key === "month") {
    const period = monthPeriod(year, Number(today.slice(5, 7)));
    start = period.start;
    end = period.end;
    label = formatMonth(today.slice(0, 7));
    previous = previousCalendarPeriod("month", start);
    previousLabel = "previous month";
    previousShort = "last month";
  } else if (key === "quarter") {
    const quarter = quarterOf(today);
    const period = quarterPeriod(year, quarter as 1 | 2 | 3 | 4);
    start = period.start;
    end = period.end;
    label = `Q${quarter} ${year}`;
    previous = previousCalendarPeriod("quarter", start);
    previousLabel = "previous quarter";
    previousShort = "last quarter";
  } else {
    const period = yearPeriod(year);
    start = period.start;
    end = period.end;
    label = String(year);
    previous = previousCalendarPeriod("year", start);
    previousLabel = "previous year";
    previousShort = "last year";
  }

  const days = diffDays(end, start) + 1;
  const elapsedPct =
    today >= end ? 100 : today < start ? 0 : round1(((diffDays(today, start) + 1) / days) * 100);
  const bucket: BucketKind = days <= 10 ? "day" : days <= 120 ? "week" : "month";

  return {
    key,
    label,
    start,
    end,
    days,
    elapsedPct,
    previous,
    previousLabel,
    previousShort,
    bucket,
    compare: params.compare !== "0",
    today,
    year,
  };
}

function buildBuckets_for(
  range: Pick<AnalyticsRange, "start" | "end">,
  kind: BucketKind,
): Bucket[] {
  const buckets: Bucket[] = [];
  if (kind === "day") {
    for (let date = range.start; date <= range.end; date = addDays(date, 1)) {
      buckets.push({
        key: date,
        label: formatDayMonth(date),
        full: formatDate(date),
        start: date,
        end: date,
      });
    }
    return buckets;
  }
  if (kind === "week") {
    let cursor = startOfISOWeek(range.start);
    while (cursor <= range.end) {
      const weekEnd = addDays(cursor, 6);
      buckets.push({
        key: cursor,
        label: formatDayMonth(cursor),
        full: `Week of ${formatDate(cursor)}`,
        start: cursor,
        end: weekEnd,
      });
      cursor = addDays(cursor, 7);
    }
    return buckets;
  }
  let month = toISOMonth(range.start);
  const endMonth = toISOMonth(range.end);
  while (month <= endMonth) {
    const period = monthKeyPeriod(month);
    buckets.push({
      key: month,
      label: formatMonthShort(month),
      full: formatMonth(month),
      start: period.start,
      end: period.end,
    });
    month = addMonthsToMonth(month, 1);
  }
  return buckets;
}

function buildBucketLookup(
  buckets: Bucket[],
  range: Pick<AnalyticsRange, "start" | "end">,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const bucket of buckets) {
    const start = bucket.start < range.start ? range.start : bucket.start;
    const end = bucket.end > range.end ? range.end : bucket.end;
    for (let date = start; date <= end; date = addDays(date, 1)) {
      map.set(date, bucket.key);
    }
  }
  return map;
}

function bucketIndex(buckets: Bucket[]): Map<string, number> {
  return new Map(buckets.map((bucket, index) => [bucket.key, index]));
}

function weekdayIndexMondayFirst(date: ISODate): number {
  const dow = parseISODate(date).getUTCDay();
  return (dow + 6) % 7;
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function startTimestamp(date: ISODate): Date {
  return new Date(startOfDayTimestamp(date));
}

/* -------------------------------------------------------------------------- */
/* Shared result types                                                        */
/* -------------------------------------------------------------------------- */

export type HeatDatum = { date: string; value: number };

export type SeriesPoint = { label: string; full: string } & Record<string, string | number>;

export type MetricPair = {
  current: number;
  previous: number;
  /** Same-length preceding period; equals previous when comparison is off. */
  deltaPct: number | null;
  spark: number[];
};

export type Overview = {
  year: {
    year: number;
    percent: number;
    day: number;
    days: number;
    goalsPct: number;
    goalCount: number;
    completedCount: number;
    status: "ahead" | "behind" | "onTrack" | "noGoals";
    sentence: string;
  };
  tiles: {
    level: {
      level: number;
      rank: string;
      totalXp: number;
      xpCurrent: number;
      xpPrevious: number;
      xpSpark: number[];
    };
    gymLevel: {
      level: number;
      rank: string;
      totalXp: number;
      xpCurrent: number;
      xpPrevious: number;
      xpSpark: number[];
    };
    streaks: {
      activeCount: number;
      totalTrackers: number;
      bestCurrent: number;
      bestName: string | null;
      bestUnit: StreakUnit;
      activeDays: number;
      previousActiveDays: number;
      spark: number[];
    };
    tasks: MetricPair;
    wins: MetricPair;
    gym: MetricPair;
    study: MetricPair & { sparkMinutes: number[] };
    finance: {
      netPaise: number;
      previousNetPaise: number;
      incomePaise: number;
      expensePaise: number;
      savingsRate: number | null;
      previousSavingsRate: number | null;
      sparkNet: number[];
    };
  };
  insights: string[];
  tasksSeries: { label: string; full: string; count: number }[];
};

export type GoalAreaProgress = {
  key: string;
  areaId: string | null;
  name: string;
  color: string;
  pct: number;
  count: number;
  completed: number;
};

export type LifeBalanceArea = {
  areaId: string;
  name: string;
  color: string;
  score: number;
  goalPct: number | null;
  activityPct: number;
};

export type GoalAtRisk = {
  id: string;
  title: string;
  areaName: string | null;
  areaColor: string;
  pct: number;
  elapsedPct: number;
  gap: number;
  periodEnd: ISODate;
  level: GoalLevel;
};

export type GoalsAnalytics = {
  areas: GoalAreaProgress[];
  radar: LifeBalanceArea[];
  atRisk: GoalAtRisk[];
  totals: { active: number; completed: number; total: number };
};

export type TrackerSmallMultiple = {
  id: string;
  name: string;
  color: string;
  unit: string;
  kind: string;
  direction: "at_least" | "at_most";
  total: number;
  activeDays: number;
  completionPct: number | null;
  points: { label: string; full: string; value: number }[];
};

export type ScreenTimeTrackerAnalytics = {
  id: string;
  name: string;
  color: string;
  unit: string;
  kind: string;
  limit: number | null;
  total: number;
  daysLogged: number;
  daysWithinLimit: number;
  points: { label: string; full: string; value: number }[];
};

export type ScreenTimeAnalytics = {
  trackers: ScreenTimeTrackerAnalytics[];
  daysLogged: number;
  daysWithinLimit: number;
};

export type StreakRow = {
  trackerId: string;
  name: string;
  color: string;
  current: number;
  best: number;
  unit: StreakUnit;
  completionPct: number | null;
  totalLabel: string;
};

export type BadmintonAnalytics = {
  trackerName: string;
  totalMatches: number;
  totalWon: number;
  winRate: number | null;
  points: { label: string; full: string; winRate: number; matches: number; won: number }[];
};

export type HabitsAnalytics = {
  activityHeatmap: { year: number; data: HeatDatum[]; activeDays: number; totalEvents: number };
  trackers: TrackerSmallMultiple[];
  streaks: StreakRow[];
  badminton: BadmintonAnalytics | null;
  screenTime: ScreenTimeAnalytics;
};

export type BodyAnalytics = {
  weight: {
    points: { label: string; full: string; date: ISODate; weight: number; movingAvg: number }[];
    target: number | null;
    latest: number | null;
    change: number | null;
  };
  measurements: {
    metric: "bodyFat" | "waist" | "chest" | "arm";
    label: string;
    unit: string;
    points: { label: string; full: string; value: number }[];
    latest: number | null;
    target: number | null;
    change: number | null;
  }[];
  sleepMood: {
    points: { date: ISODate; sleepHours: number; mood: number; energy: number | null }[];
    correlation: number | null;
    hint: string | null;
  };
};

export type LearningAnalytics = {
  totalMinutes: number;
  totalHours: number;
  finishedCount: number;
  activeDays: number;
  weekly: {
    points: SeriesPoint[];
    fields: { key: string; name: string; color: string }[];
  };
  heatmap: { year: number; data: HeatDatum[] };
  finished: {
    id: string;
    date: ISODate;
    title: string;
    fieldName: string;
    fieldColor: string;
    type: string;
  }[];
};

export type FinanceAnalytics = {
  tiles: {
    incomePaise: number;
    expensePaise: number;
    netPaise: number;
    savingsRate: number | null;
    previousIncomePaise: number;
    previousExpensePaise: number;
    previousNetPaise: number;
    previousSavingsRate: number | null;
    sparkIncome: number[];
    sparkExpense: number[];
    sparkNet: number[];
  };
  cashflow: {
    points: { label: string; full: string; incomePaise: number; expensePaise: number }[];
    bucket: BucketKind;
  };
  netWorth: {
    points: { label: string; full: string; netWorthPaise: number; savingsPaise: number }[];
  };
  categories: {
    rows: CategoryBreakdownRow[];
    totalPaise: number;
  };
  budgets: {
    month: ISOMonth;
    rows: BudgetVsActualRow[];
    limitPaise: number;
    spentPaise: number;
  };
  savingsRate: {
    points: { label: string; full: string; rate: number | null }[];
  };
};

export type GymAnalytics = {
  tiles: {
    sessions: number;
    durationMin: number;
    previousSessions: number;
    xpEarned: number;
    previousXp: number;
    totalXp: number;
    level: number;
    rank: string;
    questCleared: number;
    questResolved: number;
    questRate: number | null;
  };
  xp: {
    points: { label: string; full: string; xp: number; totalXp: number; level: number }[];
  };
  volume: {
    points: SeriesPoint[];
    series: { key: string; name: string; color: string }[];
  };
  sessions: {
    points: { label: string; full: string; sessions: number; minutes: number }[];
  };
  prs: {
    id: string;
    date: ISODate;
    exercise: string;
    muscleGroup: string;
    metric: string;
    value: number;
    unitLabel: string;
    total: number;
  }[];
  quests: {
    points: { label: string; full: string; rate: number | null; cleared: number; failed: number }[];
    cleared: number;
    failed: number;
    active: number;
    rate: number | null;
  };
};

export type MoodAnalytics = {
  trend: {
    points: { label: string; full: string; mood: number | null; energy: number | null }[];
    bucket: BucketKind;
    avgMood: number | null;
    avgEnergy: number | null;
    entries: number;
  };
  weekly: {
    points: { label: string; full: string; mood: number | null; energy: number | null }[];
  };
  bestDay: { date: ISODate; mood: number; energy: number | null } | null;
  worstDay: { date: ISODate; mood: number; energy: number | null } | null;
  weekdays: { day: string; avgMood: number | null; avgEnergy: number | null; entries: number }[];
  hints: string[];
};

export type AnalyticsPageData = {
  range: AnalyticsRange;
  tab: AnalyticsTab;
  overview?: Overview;
  goals?: GoalsAnalytics;
  habits?: HabitsAnalytics;
  activityHeatmap?: { year: number; data: HeatDatum[]; activeDays: number; totalEvents: number };
  body?: BodyAnalytics;
  learning?: LearningAnalytics;
  finance?: FinanceAnalytics;
  gym?: GymAnalytics;
  mood?: MoodAnalytics;
};

/* -------------------------------------------------------------------------- */
/* Aggregation helpers                                                        */
/* -------------------------------------------------------------------------- */

type DatedCount = { date: string; count: number };

function sumDated(rows: DatedCount[], start: ISODate, end: ISODate): number {
  let total = 0;
  for (const row of rows) {
    if (row.date >= start && row.date <= end) total += Number(row.count);
  }
  return total;
}

function bucketDated(
  rows: DatedCount[],
  buckets: Bucket[],
  dateMap: Map<string, string>,
  index: Map<string, number>,
  start: ISODate,
  end: ISODate,
): number[] {
  const values = new Array<number>(buckets.length).fill(0);
  for (const row of rows) {
    if (row.date < start || row.date > end) continue;
    const key = dateMap.get(row.date);
    if (!key) continue;
    const idx = index.get(key);
    if (idx == null) continue;
    values[idx] += Number(row.count);
  }
  return values;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) return null;
  return num / Math.sqrt(denX * denY);
}

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

async function getTrackerLogsGrouped(): Promise<
  { trackerId: string; date: string; value: number }[]
> {
  const db = await getDb();
  const rows = await db
    .select({
      trackerId: trackerLogs.trackerId,
      date: trackerLogs.date,
      value: sql<number>`coalesce(sum(${trackerLogs.value}), 0)`,
    })
    .from(trackerLogs)
    .groupBy(trackerLogs.trackerId, trackerLogs.date);
  return rows.map((row) => ({
    trackerId: row.trackerId,
    date: row.date,
    value: Number(row.value ?? 0),
  }));
}

async function buildTrackerStreaks(today: ISODate) {
  const [trackerRows, logRows] = await Promise.all([
    listTrackersWithArea(),
    getTrackerLogsGrouped(),
  ]);
  const logsByTracker = new Map<string, { date: string; value: number }[]>();
  for (const row of logRows) {
    if (!(row.value > 0)) continue;
    const list = logsByTracker.get(row.trackerId) ?? [];
    list.push({ date: row.date, value: row.value });
    logsByTracker.set(row.trackerId, list);
  }
  const streaks = trackerRows.map((tracker) => {
    const logs = logsByTracker.get(tracker.id) ?? [];
    const result = computeTrackerStreaks(logs, tracker, today);
    return {
      trackerId: tracker.id,
      name: tracker.name,
      areaColor: tracker.areaColor,
      current: result.current,
      best: result.best,
      unit: result.unit,
    };
  });
  return { trackerRows, logRows, streaks };
}

async function getActivityHeatmap(
  year: number,
): Promise<{ year: number; data: HeatDatum[]; activeDays: number; totalEvents: number }> {
  const db = await getDb();
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const startTs = startTimestamp(start);
  const endTs = startTimestamp(addDays(end, 1));

  const [trackerRows, taskRows, winRows, workoutRows, studyRows, txRows, bodyRows, entryRows] =
    await Promise.all([
      db
        .select({ date: trackerLogs.date, value: sql<number>`count(*)` })
        .from(trackerLogs)
        .where(
          and(
            gte(trackerLogs.date, start),
            lte(trackerLogs.date, end),
            sql`${trackerLogs.value} > 0`,
          ),
        )
        .groupBy(trackerLogs.date),
      db
        .select({ date: istDate(tasks.doneAt), value: sql<number>`count(*)` })
        .from(tasks)
        .where(and(eq(tasks.status, "done"), gte(tasks.doneAt, startTs), lt(tasks.doneAt, endTs)))
        .groupBy(istDate(tasks.doneAt)),
      db
        .select({ date: wins.date, value: sql<number>`count(*)` })
        .from(wins)
        .where(and(gte(wins.date, start), lte(wins.date, end)))
        .groupBy(wins.date),
      db
        .select({ date: workouts.date, value: sql<number>`count(*)` })
        .from(workouts)
        .where(and(gte(workouts.date, start), lte(workouts.date, end)))
        .groupBy(workouts.date),
      db
        .select({ date: learningSessions.date, value: sql<number>`count(*)` })
        .from(learningSessions)
        .where(and(gte(learningSessions.date, start), lte(learningSessions.date, end)))
        .groupBy(learningSessions.date),
      db
        .select({ date: transactions.date, value: sql<number>`count(*)` })
        .from(transactions)
        .where(and(gte(transactions.date, start), lte(transactions.date, end)))
        .groupBy(transactions.date),
      db
        .select({ date: bodyMetrics.date, value: sql<number>`count(*)` })
        .from(bodyMetrics)
        .where(and(gte(bodyMetrics.date, start), lte(bodyMetrics.date, end)))
        .groupBy(bodyMetrics.date),
      db
        .select({ date: dailyEntries.date, value: sql<number>`count(*)` })
        .from(dailyEntries)
        .where(
          and(
            gte(dailyEntries.date, start),
            lte(dailyEntries.date, end),
            or(isNotNull(dailyEntries.mood), isNotNull(dailyEntries.energy)),
          ),
        )
        .groupBy(dailyEntries.date),
    ]);

  const totals = new Map<string, number>();
  const add = (rows: Array<{ date: string | null; value: number }>, cap?: number) => {
    for (const row of rows) {
      if (!row.date) continue;
      const value = Number(row.value ?? 0);
      const contribution = cap ? Math.min(cap, value) : value;
      if (contribution > 0) totals.set(row.date, (totals.get(row.date) ?? 0) + contribution);
    }
  };
  add(trackerRows);
  add(taskRows);
  add(winRows);
  add(workoutRows);
  add(studyRows);
  add(txRows, 1);
  add(bodyRows, 1);
  add(entryRows, 1);

  const data = [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
  const totalEvents = data.reduce((total, item) => total + item.value, 0);
  return { year, data, activeDays: data.length, totalEvents };
}

async function getOverview(
  range: AnalyticsRange,
  today: ISODate,
  snapshot: PlanningSnapshot,
): Promise<Overview> {
  const db = await getDb();
  const buckets = buildBuckets_for(range, range.bucket);
  const lookup = buildBucketLookup(buckets, range);
  const indexMap = bucketIndex(buckets);
  const earlierStart = range.compare ? range.previous.start : range.start;
  const earlierTs = startTimestamp(earlierStart);
  const endTs = startTimestamp(addDays(range.end, 1));

  const [
    taskRowsRaw,
    winRows,
    workoutRows,
    studyRows,
    txRows,
    xpRows,
    xpTotalRow,
    gymXpRows,
    gymXpTotalRow,
    trackerData,
  ] = await Promise.all([
    db
      .select({ date: istDate(tasks.doneAt), count: sql<number>`count(*)` })
      .from(tasks)
      .where(and(eq(tasks.status, "done"), gte(tasks.doneAt, earlierTs), lt(tasks.doneAt, endTs)))
      .groupBy(istDate(tasks.doneAt)),
    db
      .select({ date: wins.date, count: sql<number>`count(*)` })
      .from(wins)
      .where(and(gte(wins.date, earlierStart), lte(wins.date, range.end)))
      .groupBy(wins.date),
    db
      .select({
        date: workouts.date,
        count: sql<number>`count(*)`,
        minutes: sql<number>`coalesce(sum(${workouts.durationMin}), 0)`,
      })
      .from(workouts)
      .where(and(gte(workouts.date, earlierStart), lte(workouts.date, range.end)))
      .groupBy(workouts.date),
    db
      .select({
        date: learningSessions.date,
        minutes: sql<number>`coalesce(sum(${learningSessions.minutes}), 0)`,
      })
      .from(learningSessions)
      .where(and(gte(learningSessions.date, earlierStart), lte(learningSessions.date, range.end)))
      .groupBy(learningSessions.date),
    db
      .select({
        date: transactions.date,
        type: transactions.type,
        total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      })
      .from(transactions)
      .where(and(gte(transactions.date, earlierStart), lte(transactions.date, range.end)))
      .groupBy(transactions.date, transactions.type),
    db
      .select({ date: istDate(xpEvents.ts), xp: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
      .from(xpEvents)
      .where(and(gte(xpEvents.ts, earlierTs), lt(xpEvents.ts, endTs)))
      .groupBy(istDate(xpEvents.ts)),
    db.select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` }).from(xpEvents),
    db
      .select({ date: istDate(xpEvents.ts), xp: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
      .from(xpEvents)
      .where(and(eq(xpEvents.module, "gym"), gte(xpEvents.ts, earlierTs), lt(xpEvents.ts, endTs)))
      .groupBy(istDate(xpEvents.ts)),
    db
      .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
      .from(xpEvents)
      .where(eq(xpEvents.module, "gym")),
    buildTrackerStreaks(today),
  ]);

  const taskRows: DatedCount[] = taskRowsRaw.map((row) => ({
    date: row.date,
    count: Number(row.count ?? 0),
  }));
  const winRowsDated: DatedCount[] = winRows.map((row) => ({
    date: row.date,
    count: Number(row.count ?? 0),
  }));
  const workoutRowsDated: DatedCount[] = workoutRows.map((row) => ({
    date: row.date,
    count: Number(row.count ?? 0),
  }));
  const studyRowsDated: DatedCount[] = studyRows.map((row) => ({
    date: row.date,
    count: Number(row.minutes ?? 0),
  }));

  const noPrevious = !range.compare;
  const tasksCurrent = sumDated(taskRows, range.start, range.end);
  const tasksPrevious = noPrevious
    ? 0
    : sumDated(taskRows, range.previous.start, range.previous.end);
  const winsCurrent = sumDated(winRowsDated, range.start, range.end);
  const winsPrevious = noPrevious
    ? 0
    : sumDated(winRowsDated, range.previous.start, range.previous.end);
  const gymCurrent = sumDated(workoutRowsDated, range.start, range.end);
  const gymPrevious = noPrevious
    ? 0
    : sumDated(workoutRowsDated, range.previous.start, range.previous.end);
  const studyMinutesCurrent = sumDated(studyRowsDated, range.start, range.end);
  const studyMinutesPrevious = noPrevious
    ? 0
    : sumDated(studyRowsDated, range.previous.start, range.previous.end);

  const tasksSpark = bucketDated(taskRows, buckets, lookup, indexMap, range.start, range.end);
  const tasksSeries = buckets.map((bucket, index) => ({
    label: bucket.label,
    full: bucket.full,
    count: tasksSpark[index] ?? 0,
  }));
  const winsSpark = bucketDated(winRowsDated, buckets, lookup, indexMap, range.start, range.end);
  const gymSpark = bucketDated(workoutRowsDated, buckets, lookup, indexMap, range.start, range.end);
  const studySparkMinutes = bucketDated(
    studyRowsDated,
    buckets,
    lookup,
    indexMap,
    range.start,
    range.end,
  );

  const txSparkIncome = new Array<number>(buckets.length).fill(0);
  const txSparkExpense = new Array<number>(buckets.length).fill(0);
  let incomeCurrent = 0;
  let expenseCurrent = 0;
  let incomePrevious = 0;
  let expensePrevious = 0;
  for (const row of txRows) {
    const amount = Number(row.total ?? 0);
    const isCurrent = row.date >= range.start && row.date <= range.end;
    const isPrevious =
      !noPrevious && row.date >= range.previous.start && row.date <= range.previous.end;
    if (isCurrent) {
      if (row.type === "income") incomeCurrent += amount;
      else expenseCurrent += amount;
      const key = lookup.get(row.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) {
        if (row.type === "income") txSparkIncome[idx] += amount;
        else txSparkExpense[idx] += amount;
      }
    } else if (isPrevious) {
      if (row.type === "income") incomePrevious += amount;
      else expensePrevious += amount;
    }
  }
  const netCurrent = incomeCurrent - expenseCurrent;
  const netPrevious = incomePrevious - expensePrevious;
  const savingsRate = incomeCurrent > 0 ? round1((netCurrent / incomeCurrent) * 100) : null;
  const previousSavingsRate =
    incomePrevious > 0 ? round1((netPrevious / incomePrevious) * 100) : null;
  const netSpark = buckets.map((_, index) => txSparkIncome[index] - txSparkExpense[index]);

  let xpCurrent = 0;
  let xpPrevious = 0;
  const xpSpark = new Array<number>(buckets.length).fill(0);
  for (const row of xpRows) {
    if (!row.date) continue;
    const xp = Number(row.xp ?? 0);
    if (row.date >= range.start && row.date <= range.end) {
      xpCurrent += xp;
      const key = lookup.get(row.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) xpSpark[idx] += xp;
    } else if (!noPrevious && row.date >= range.previous.start && row.date <= range.previous.end) {
      xpPrevious += xp;
    }
  }
  const totalXp = Number(xpTotalRow[0]?.total ?? 0);
  const levelInfo = levelFromXp(totalXp);

  let gymXpCurrent = 0;
  let gymXpPrevious = 0;
  const gymXpSpark = new Array<number>(buckets.length).fill(0);
  for (const row of gymXpRows) {
    if (!row.date) continue;
    const xp = Number(row.xp ?? 0);
    if (row.date >= range.start && row.date <= range.end) {
      gymXpCurrent += xp;
      const key = lookup.get(row.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) gymXpSpark[idx] += xp;
    } else if (!noPrevious && row.date >= range.previous.start && row.date <= range.previous.end) {
      gymXpPrevious += xp;
    }
  }
  const gymTotalXp = Number(gymXpTotalRow[0]?.total ?? 0);
  const gymLevelInfo = levelFromXp(gymTotalXp);

  const activeDates = new Set<string>();
  const previousActiveDates = new Set<string>();
  const activeDateValues = new Map<string, number>();
  for (const log of trackerData.logRows) {
    if (!(log.value > 0)) continue;
    if (log.date >= range.start && log.date <= range.end) {
      activeDates.add(log.date);
      activeDateValues.set(log.date, (activeDateValues.get(log.date) ?? 0) + log.value);
    } else if (!noPrevious && log.date >= range.previous.start && log.date <= range.previous.end) {
      previousActiveDates.add(log.date);
    }
  }
  const activeSpark = new Array<number>(buckets.length).fill(0);
  for (const [date, value] of activeDateValues) {
    const key = lookup.get(date);
    const idx = key ? indexMap.get(key) : undefined;
    if (idx != null) activeSpark[idx] += value;
  }
  const activeStreaks = trackerData.streaks.filter((item) => item.current > 0);
  const bestCurrent = activeStreaks.reduce(
    (best, item) => (item.current > best.current ? item : best),
    {
      trackerId: "",
      name: null as string | null,
      areaColor: null as AreaColor | null,
      current: 0,
      best: 0,
      unit: "day" as StreakUnit,
    },
  );
  const bestName =
    bestCurrent.current > 0
      ? bestCurrent.name
      : trackerData.streaks.reduce((best, item) => (item.best > best.best ? item : best), {
          trackerId: "",
          name: null as string | null,
          current: 0,
          best: 0,
          unit: "day" as StreakUnit,
        }).name;

  const yearInfo = yearProgress(today);
  const yearStart = yearPeriod(yearInfo.year);
  const yearGoals = snapshot.goals.filter(
    (goal) =>
      goal.level === "year" &&
      goal.status !== "archived" &&
      goal.status !== "paused" &&
      goal.periodStart <= yearStart.end &&
      goal.periodEnd >= yearStart.start,
  );
  let goalsPct = 0;
  let completedCount = 0;
  if (yearGoals.length > 0) {
    let total = 0;
    for (const goal of yearGoals) {
      if (goal.status === "completed") {
        total += 100;
        completedCount += 1;
        continue;
      }
      const progress = snapshot.progress.get(goal.id);
      total += progress ? progress.pct : Math.max(0, Math.min(100, goal.manualProgress));
    }
    goalsPct = Math.round(total / yearGoals.length);
  }
  const diff = goalsPct - yearInfo.percent;
  const status: Overview["year"]["status"] =
    yearGoals.length === 0 ? "noGoals" : diff >= 2 ? "ahead" : diff <= -2 ? "behind" : "onTrack";
  const sentence =
    status === "noGoals"
      ? `No ${yearInfo.year} yearly goals yet — add goals to track progress against the calendar.`
      : status === "ahead"
        ? `${formatPercent(yearInfo.percent)} of ${yearInfo.year} has elapsed and your yearly goals are ${formatPercent(goalsPct)} done — ${Math.abs(Math.round(diff))} points ahead of schedule.`
        : status === "behind"
          ? `${formatPercent(yearInfo.percent)} of ${yearInfo.year} has elapsed but your yearly goals are ${formatPercent(goalsPct)} done — ${Math.abs(Math.round(diff))} points behind schedule.`
          : `${formatPercent(yearInfo.percent)} of ${yearInfo.year} has elapsed and your yearly goals are ${formatPercent(goalsPct)} done — right on schedule.`;

  const insights = await buildInsights({
    range,
    today,
    snapshot,
    buckets,
    lookup,
    indexMap,
    tasksCurrent,
    tasksPrevious,
    taskRows,
    gymCurrent,
    gymPrevious,
    studyMinutesCurrent,
    studyMinutesPrevious,
    winsCurrent,
    winsPrevious,
    activeDays: activeDates.size,
    streaks: trackerData.streaks,
    incomeCurrent,
    expenseCurrent,
    netCurrent,
    savingsRate,
    previousSavingsRate,
    xpCurrent,
    totalXp,
    level: levelInfo.level,
    rank: levelInfo.rank,
  });

  return {
    year: {
      year: yearInfo.year,
      percent: yearInfo.percent,
      day: yearInfo.day,
      days: yearInfo.days,
      goalsPct,
      goalCount: yearGoals.length,
      completedCount,
      status,
      sentence,
    },
    tiles: {
      level: {
        level: levelInfo.level,
        rank: levelInfo.rank,
        totalXp,
        xpCurrent,
        xpPrevious,
        xpSpark,
      },
      gymLevel: {
        level: gymLevelInfo.level,
        rank: gymLevelInfo.rank,
        totalXp: gymTotalXp,
        xpCurrent: gymXpCurrent,
        xpPrevious: gymXpPrevious,
        xpSpark: gymXpSpark,
      },
      streaks: {
        activeCount: activeStreaks.length,
        totalTrackers: trackerData.trackerRows.length,
        bestCurrent: bestCurrent.current,
        bestName: bestName ?? null,
        bestUnit: bestCurrent.unit,
        activeDays: activeDates.size,
        previousActiveDays: previousActiveDates.size,
        spark: activeSpark,
      },
      tasks: {
        current: tasksCurrent,
        previous: tasksPrevious,
        deltaPct: percentChange(tasksCurrent, tasksPrevious),
        spark: tasksSpark,
      },
      wins: {
        current: winsCurrent,
        previous: winsPrevious,
        deltaPct: percentChange(winsCurrent, winsPrevious),
        spark: winsSpark,
      },
      gym: {
        current: gymCurrent,
        previous: gymPrevious,
        deltaPct: percentChange(gymCurrent, gymPrevious),
        spark: gymSpark,
      },
      study: {
        current: studyMinutesCurrent,
        previous: studyMinutesPrevious,
        deltaPct: percentChange(studyMinutesCurrent, studyMinutesPrevious),
        spark: studySparkMinutes.map((minutes) => round2(minutes / 60)),
        sparkMinutes: studySparkMinutes,
      },
      finance: {
        netPaise: netCurrent,
        previousNetPaise: netPrevious,
        incomePaise: incomeCurrent,
        expensePaise: expenseCurrent,
        savingsRate,
        previousSavingsRate,
        sparkNet: netSpark,
      },
    },
    insights,
    tasksSeries,
  };
}

type InsightInput = {
  range: AnalyticsRange;
  today: ISODate;
  snapshot: PlanningSnapshot;
  buckets: Bucket[];
  lookup: Map<string, string>;
  indexMap: Map<string, number>;
  tasksCurrent: number;
  tasksPrevious: number;
  taskRows: DatedCount[];
  gymCurrent: number;
  gymPrevious: number;
  studyMinutesCurrent: number;
  studyMinutesPrevious: number;
  winsCurrent: number;
  winsPrevious: number;
  activeDays: number;
  streaks: Awaited<ReturnType<typeof buildTrackerStreaks>>["streaks"];
  incomeCurrent: number;
  expenseCurrent: number;
  netCurrent: number;
  savingsRate: number | null;
  previousSavingsRate: number | null;
  xpCurrent: number;
  totalXp: number;
  level: number;
  rank: string;
};

async function buildInsights(input: InsightInput): Promise<string[]> {
  const { range } = input;
  const budgetMonth = resolveBudgetMonth(range, input.today);
  const [categories, budgets] = await Promise.all([
    getCategoryBreakdown(range, "expense"),
    getBudgetVsActual(budgetMonth),
  ]);
  const insights: string[] = [];
  const hours = (minutes: number) =>
    `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(minutes / 60)} h`;
  const number = (value: number) =>
    new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);

  const comparatives = [
    {
      name: "Tasks completed",
      current: input.tasksCurrent,
      previous: input.tasksPrevious,
      unit: "",
    },
    { name: "Gym sessions", current: input.gymCurrent, previous: input.gymPrevious, unit: "" },
    {
      name: "Study hours",
      current: input.studyMinutesCurrent,
      previous: input.studyMinutesPrevious,
      unit: "minutes",
    },
    { name: "Wins logged", current: input.winsCurrent, previous: input.winsPrevious, unit: "" },
  ];
  if (range.compare) {
    let bestImprovement: { text: string; pct: number } | null = null;
    for (const metric of comparatives) {
      if (metric.previous <= 0 || metric.current <= metric.previous) continue;
      if (metric.unit !== "minutes" && metric.current - metric.previous < 1) continue;
      const pct = Math.round(((metric.current - metric.previous) / metric.previous) * 100);
      if (pct <= 0) continue;
      if (!bestImprovement || pct > bestImprovement.pct) {
        const cur = metric.unit === "minutes" ? hours(metric.current) : number(metric.current);
        const prev = metric.unit === "minutes" ? hours(metric.previous) : number(metric.previous);
        bestImprovement = {
          pct,
          text: `${metric.name} are up ${pct}% vs ${range.previousShort} — ${cur} vs ${prev}.`,
        };
      }
    }
    if (bestImprovement) insights.push(bestImprovement.text);
  }

  const bestCurrent = input.streaks.reduce(
    (best, item) => (item.current > best.current ? item : best),
    input.streaks[0] ?? {
      name: "",
      current: 0,
      best: 0,
      unit: "day" as StreakUnit,
      trackerId: "",
      areaColor: null,
    },
  );
  const bestEver = input.streaks.reduce(
    (best, item) => (item.best > best.best ? item : best),
    input.streaks[0] ?? {
      name: "",
      current: 0,
      best: 0,
      unit: "day" as StreakUnit,
      trackerId: "",
      areaColor: null,
    },
  );
  const streakWord = (count: number, unit: StreakUnit) =>
    `${count} ${unit}${count === 1 ? "" : "s"}`;
  if (bestCurrent && bestCurrent.current > 0) {
    insights.push(
      `${bestCurrent.name} has your longest active streak at ${streakWord(bestCurrent.current, bestCurrent.unit)} (best ${streakWord(bestCurrent.best, bestCurrent.unit)}).`,
    );
  } else if (bestEver && bestEver.best > 0) {
    insights.push(
      `${bestEver.name} holds your longest streak at ${streakWord(bestEver.best, bestEver.unit)}.`,
    );
  }

  const overspent = budgets.filter(
    (row) => row.status === "over" && row.spentPaise > row.limitPaise,
  );
  if (overspent.length > 0) {
    const worst = [...overspent].sort(
      (a, b) => b.spentPaise - b.limitPaise - (a.spentPaise - a.limitPaise),
    )[0];
    insights.push(
      `${worst.name} is over budget by ${formatIndianRupees(worst.spentPaise - worst.limitPaise)} in ${formatMonth(budgetMonth)} (${formatPercent(worst.pct)} of ${formatIndianRupees(worst.limitPaise)}).`,
    );
  } else if (categories.length > 0) {
    const top = categories[0];
    const total = input.expenseCurrent || categories.reduce((sum, row) => sum + row.total, 0);
    const share = total > 0 ? Math.round((top.total / total) * 100) : 0;
    insights.push(
      `${top.name} is your biggest expense at ${formatPercent(share)} of spending (${formatIndianRupees(top.total)}) in ${range.label}.`,
    );
  }

  if (input.taskRows.length > 0) {
    const weekdayTotals = new Array<number>(7).fill(0);
    for (const row of input.taskRows) {
      if (row.date < range.start || row.date > range.end) continue;
      weekdayTotals[weekdayIndexMondayFirst(row.date)] += Number(row.count);
    }
    let bestIdx = 0;
    let bestCount = 0;
    for (let i = 0; i < 7; i += 1) {
      if (weekdayTotals[i] > bestCount) {
        bestCount = weekdayTotals[i];
        bestIdx = i;
      }
    }
    if (bestCount > 0) {
      insights.push(
        `${WEEKDAY_LONG[bestIdx]} is your most productive weekday — ${bestCount} ${bestCount === 1 ? "task" : "tasks"} completed in ${range.label}.`,
      );
    }
  }

  if (input.savingsRate != null && input.incomeCurrent > 0) {
    if (input.previousSavingsRate != null && input.previousSavingsRate !== input.savingsRate) {
      const direction = input.savingsRate > input.previousSavingsRate ? "up from" : "down from";
      insights.push(
        `You saved ${formatPercent(input.savingsRate)} of income in ${range.label}, ${direction} ${formatPercent(input.previousSavingsRate)} ${range.previousShort}.`,
      );
    } else {
      insights.push(`You saved ${formatPercent(input.savingsRate)} of income in ${range.label}.`);
    }
  } else if (input.totalXp > 0) {
    insights.push(
      `Overall level ${input.level} (Rank ${input.rank}) with ${number(input.totalXp)} XP — ${number(input.xpCurrent)} earned in ${range.label}.`,
    );
  }

  if (input.activeDays > 0 && insights.length < 4) {
    insights.push(
      `You were active on ${input.activeDays} ${input.activeDays === 1 ? "day" : "days"} in ${range.label}.`,
    );
  }

  return insights.slice(0, 5);
}

function formatIndianRupees(paise: number): string {
  return formatINR(paise);
}

/* -------------------------------------------------------------------------- */
/* Goals                                                                      */
/* -------------------------------------------------------------------------- */

async function getGoalsAnalytics(
  range: AnalyticsRange,
  today: ISODate,
  snapshot: PlanningSnapshot,
): Promise<GoalsAnalytics> {
  const db = await getDb();
  const areaById = new Map(snapshot.areas.map((area) => [area.id, area]));
  const relevantGoals = snapshot.goals.filter(
    (goal) =>
      goal.status !== "archived" &&
      goal.status !== "paused" &&
      goal.periodStart <= range.end &&
      goal.periodEnd >= range.start,
  );
  const progressOf = (goal: Goal): number => {
    if (goal.status === "completed") return 100;
    const progress = snapshot.progress.get(goal.id);
    return progress ? progress.pct : clampPct(goal.manualProgress);
  };

  const areaProgressMap = new Map<
    string,
    {
      name: string;
      color: string;
      areaId: string | null;
      total: number;
      count: number;
      completed: number;
    }
  >();
  for (const goal of relevantGoals) {
    const key = goal.areaId ?? "__none__";
    const area = goal.areaId ? areaById.get(goal.areaId) : undefined;
    const entry = areaProgressMap.get(key) ?? {
      name: area?.name ?? "Unassigned",
      color: area ? areaColorVar(area.color) : "var(--area-gray)",
      areaId: goal.areaId,
      total: 0,
      count: 0,
      completed: 0,
    };
    entry.total += progressOf(goal);
    entry.count += 1;
    if (goal.status === "completed") entry.completed += 1;
    areaProgressMap.set(key, entry);
  }
  const areaOrder = new Map(snapshot.areas.map((area, index) => [area.id, index]));
  const areas: GoalAreaProgress[] = [...areaProgressMap.entries()]
    .map(([key, entry]) => ({
      key,
      areaId: entry.areaId,
      name: entry.name,
      color: entry.color,
      pct: entry.count > 0 ? Math.round(entry.total / entry.count) : 0,
      count: entry.count,
      completed: entry.completed,
    }))
    .sort((a, b) => {
      const ai = a.areaId ? (areaOrder.get(a.areaId) ?? 99) : 100;
      const bi = b.areaId ? (areaOrder.get(b.areaId) ?? 99) : 100;
      return ai - bi;
    });

  const rangeStartTs = startTimestamp(range.start);
  const rangeEndTs = startTimestamp(addDays(range.end, 1));
  const [taskByArea, trackerByArea, winByArea, workoutRows, studyRows, bodyRows, txRows] =
    await Promise.all([
      db
        .select({ areaId: tasks.areaId, count: sql<number>`count(*)` })
        .from(tasks)
        .where(
          and(
            eq(tasks.status, "done"),
            gte(tasks.doneAt, rangeStartTs),
            lt(tasks.doneAt, rangeEndTs),
          ),
        )
        .groupBy(tasks.areaId),
      db
        .select({ areaId: trackers.areaId, count: sql<number>`count(*)` })
        .from(trackerLogs)
        .innerJoin(trackers, eq(trackerLogs.trackerId, trackers.id))
        .where(and(gte(trackerLogs.date, range.start), lte(trackerLogs.date, range.end)))
        .groupBy(trackers.areaId),
      db
        .select({ areaId: wins.areaId, count: sql<number>`count(*)` })
        .from(wins)
        .where(and(gte(wins.date, range.start), lte(wins.date, range.end)))
        .groupBy(wins.areaId),
      db
        .select({ count: sql<number>`count(*)` })
        .from(workouts)
        .where(and(gte(workouts.date, range.start), lte(workouts.date, range.end))),
      db
        .select({ count: sql<number>`count(*)` })
        .from(learningSessions)
        .where(and(gte(learningSessions.date, range.start), lte(learningSessions.date, range.end))),
      db
        .select({ count: sql<number>`count(*)` })
        .from(bodyMetrics)
        .where(and(gte(bodyMetrics.date, range.start), lte(bodyMetrics.date, range.end))),
      db
        .select({ count: sql<number>`count(*)` })
        .from(transactions)
        .where(and(gte(transactions.date, range.start), lte(transactions.date, range.end))),
    ]);

  const activityByArea = new Map<string, number>();
  const addAreaActivity = (areaId: string | null, count: number) => {
    if (!areaId || !(count > 0)) return;
    activityByArea.set(areaId, (activityByArea.get(areaId) ?? 0) + count);
  };
  for (const row of taskByArea) addAreaActivity(row.areaId, Number(row.count ?? 0));
  for (const row of trackerByArea) addAreaActivity(row.areaId, Number(row.count ?? 0));
  for (const row of winByArea) addAreaActivity(row.areaId, Number(row.count ?? 0));

  const findArea = (pattern: RegExp) =>
    snapshot.areas.find((area) => pattern.test(area.name))?.id ?? null;
  addAreaActivity(
    findArea(/health|body|fit/i),
    Number(workoutRows[0]?.count ?? 0) + Number(bodyRows[0]?.count ?? 0),
  );
  addAreaActivity(findArea(/learn|study|read/i), Number(studyRows[0]?.count ?? 0));
  addAreaActivity(findArea(/financ|money|wallet/i), Number(txRows[0]?.count ?? 0));

  const goalPctByArea = new Map<string, number>();
  for (const area of snapshot.areas) {
    const areaGoals = relevantGoals.filter((goal) => goal.areaId === area.id);
    if (areaGoals.length > 0) {
      goalPctByArea.set(
        area.id,
        Math.round(areaGoals.reduce((sum, goal) => sum + progressOf(goal), 0) / areaGoals.length),
      );
    }
  }
  const expectedEvents = Math.max(1, (range.days * 3) / 7);
  const radar: LifeBalanceArea[] = snapshot.areas.map((area) => {
    const activityCount = activityByArea.get(area.id) ?? 0;
    const activityPct = Math.min(100, Math.round((activityCount / expectedEvents) * 100));
    const goalPct = goalPctByArea.get(area.id) ?? null;
    const score = goalPct != null ? Math.round(goalPct * 0.6 + activityPct * 0.4) : activityPct;
    return {
      areaId: area.id,
      name: area.name,
      color: areaColorVar(area.color),
      score: clampPct(score),
      goalPct,
      activityPct,
    };
  });

  const atRisk: GoalAtRisk[] = [];
  for (const goal of snapshot.goals) {
    if (goal.status !== "active") continue;
    if (goal.periodStart > range.end || goal.periodEnd < range.start) continue;
    const goalDays = diffDays(goal.periodEnd, goal.periodStart) + 1;
    const elapsedPct =
      today >= goal.periodEnd
        ? 100
        : today < goal.periodStart
          ? 0
          : round1(((diffDays(today, goal.periodStart) + 1) / goalDays) * 100);
    const pct = progressOf(goal);
    if (elapsedPct < 10) continue;
    if (pct + 1 >= elapsedPct) continue;
    const area = goal.areaId ? areaById.get(goal.areaId) : undefined;
    atRisk.push({
      id: goal.id,
      title: goal.title,
      areaName: area?.name ?? null,
      areaColor: area ? areaColorVar(area.color) : "var(--area-gray)",
      pct,
      elapsedPct,
      gap: round1(elapsedPct - pct),
      periodEnd: goal.periodEnd,
      level: goal.level,
    });
  }
  atRisk.sort((a, b) => b.gap - a.gap);

  return {
    areas,
    radar,
    atRisk: atRisk.slice(0, 8),
    totals: {
      active: relevantGoals.filter((goal) => goal.status === "active").length,
      completed: relevantGoals.filter((goal) => goal.status === "completed").length,
      total: relevantGoals.length,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Habits & hobbies                                                           */
/* -------------------------------------------------------------------------- */

function completionForTracker(
  total: number,
  targetValue: number | null,
  targetPeriod: "day" | "week" | "month",
  rangeDays: number,
): number | null {
  if (targetValue == null || !(targetValue > 0)) return null;
  const periods =
    targetPeriod === "day"
      ? rangeDays
      : targetPeriod === "week"
        ? rangeDays / 7
        : rangeDays / 30.4375;
  if (periods <= 0) return null;
  return Math.round((total / (targetValue * periods)) * 100);
}

async function getHabitsAnalytics(range: AnalyticsRange, today: ISODate): Promise<HabitsAnalytics> {
  const db = await getDb();
  const buckets = buildBuckets_for(range, range.bucket);
  const lookup = buildBucketLookup(buckets, range);
  const indexMap = bucketIndex(buckets);
  const [trackerRows, logRows, activityHeatmap] = await Promise.all([
    listTrackersWithArea(),
    getTrackerLogsGrouped(),
    getActivityHeatmap(yearOf(today)),
  ]);

  const logsByTracker = new Map<string, { date: string; value: number }[]>();
  for (const row of logRows) {
    const list = logsByTracker.get(row.trackerId) ?? [];
    list.push({ date: row.date, value: row.value });
    logsByTracker.set(row.trackerId, list);
  }

  const trackersResult: TrackerSmallMultiple[] = [];
  const streaksResult: StreakRow[] = [];
  trackerRows.forEach((tracker, trackerIndex) => {
    const logs = logsByTracker.get(tracker.id) ?? [];
    const color = tracker.areaColor
      ? areaColorVar(tracker.areaColor)
      : [
          "var(--accent)",
          "var(--area-green)",
          "var(--area-orange)",
          "var(--area-purple)",
          "var(--area-blue)",
          "var(--area-pink)",
        ][trackerIndex % 6];
    const bucketValues = new Array<number>(buckets.length).fill(0);
    const activeDates = new Set<string>();
    let total = 0;
    for (const log of logs) {
      if (!(log.value > 0)) continue;
      if (log.date < range.start || log.date > range.end) continue;
      total += log.value;
      activeDates.add(log.date);
      const key = lookup.get(log.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) bucketValues[idx] += log.value;
    }
    const direction = normalizeTargetDirection(tracker.targetDirection);
    let completionPct: number | null;
    if (direction === "at_most") {
      const dateTotals = new Map<string, number>();
      for (const log of logs) {
        if (log.date < range.start || log.date > range.end) continue;
        if (log.value < 0) continue;
        dateTotals.set(log.date, (dateTotals.get(log.date) ?? 0) + log.value);
      }
      if (
        dateTotals.size > 0 &&
        tracker.targetValue != null &&
        tracker.targetValue > 0
      ) {
        let within = 0;
        for (const value of dateTotals.values()) {
          if (isTargetMet(value, tracker.targetValue, "at_most")) within += 1;
        }
        completionPct = Math.round((within / dateTotals.size) * 100);
      } else {
        completionPct = null;
      }
    } else {
      completionPct = completionForTracker(
        total,
        tracker.targetValue,
        tracker.targetPeriod,
        range.days,
      );
    }
    const streak = computeTrackerStreaks(logs, tracker, today);
    const totalLabel = `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(total)}${tracker.unit ? ` ${tracker.unit}` : ""}`;
    trackersResult.push({
      id: tracker.id,
      name: tracker.name,
      color,
      unit: tracker.unit,
      kind: tracker.kind,
      direction,
      total,
      activeDays: activeDates.size,
      completionPct,
      points: buckets.map((bucket, index) => ({
        label: bucket.label,
        full: bucket.full,
        value: round2(bucketValues[index]),
      })),
    });
    streaksResult.push({
      trackerId: tracker.id,
      name: tracker.name,
      color,
      current: streak.current,
      best: streak.best,
      unit: streak.unit,
      completionPct,
      totalLabel,
    });
  });

  let badminton: BadmintonAnalytics | null = null;
  const badmintonTracker = trackerRows.find((tracker) => /badminton/i.test(tracker.name));
  if (badmintonTracker) {
    const badmintonLogs = await db
      .select({ date: trackerLogs.date, value: trackerLogs.value, meta: trackerLogs.meta })
      .from(trackerLogs)
      .where(
        and(
          eq(trackerLogs.trackerId, badmintonTracker.id),
          gte(trackerLogs.date, range.start),
          lte(trackerLogs.date, range.end),
        ),
      );
    const bucketPlayed = new Array<number>(buckets.length).fill(0);
    const bucketWon = new Array<number>(buckets.length).fill(0);
    let totalMatches = 0;
    let totalWon = 0;
    for (const log of badmintonLogs) {
      const meta = log.meta ?? {};
      const played = typeof meta.matchesPlayed === "number" ? meta.matchesPlayed : 0;
      const won = typeof meta.matchesWon === "number" ? meta.matchesWon : 0;
      if (!(played > 0)) continue;
      totalMatches += played;
      totalWon += Math.min(won, played);
      const key = lookup.get(log.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) {
        bucketPlayed[idx] += played;
        bucketWon[idx] += Math.min(won, played);
      }
    }
    const points = buckets
      .map((bucket, index) => {
        const matches = bucketPlayed[index];
        if (matches <= 0) return null;
        const won = bucketWon[index];
        return {
          label: bucket.label,
          full: bucket.full,
          winRate: Math.round((won / matches) * 100),
          matches,
          won,
        };
      })
      .filter((point): point is NonNullable<typeof point> => point !== null);
    badminton = {
      trackerName: badmintonTracker.name,
      totalMatches,
      totalWon,
      winRate: totalMatches > 0 ? Math.round((totalWon / totalMatches) * 100) : null,
      points,
    };
  }

  const fallbackColors = [
    "var(--accent)",
    "var(--area-green)",
    "var(--area-orange)",
    "var(--area-purple)",
    "var(--area-blue)",
    "var(--area-pink)",
  ];
  const screenTimeRows: ScreenTimeTrackerAnalytics[] = [];
  const screenDayStatus = new Map<string, boolean>();
  trackerRows.forEach((tracker, trackerIndex) => {
    if (!tracker.active || !isScreenTimeTracker(tracker)) return;
    const logs = logsByTracker.get(tracker.id) ?? [];
    const color = tracker.areaColor
      ? areaColorVar(tracker.areaColor)
      : fallbackColors[trackerIndex % fallbackColors.length];
    const bucketValues = new Array<number>(buckets.length).fill(0);
    const dateTotals = new Map<string, number>();
    let total = 0;
    for (const log of logs) {
      if (log.date < range.start || log.date > range.end) continue;
      if (log.value < 0) continue;
      dateTotals.set(log.date, (dateTotals.get(log.date) ?? 0) + log.value);
      total += log.value;
      const key = lookup.get(log.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) bucketValues[idx] += log.value;
    }
    const limit =
      tracker.targetValue != null && tracker.targetValue > 0 ? tracker.targetValue : null;
    let daysWithinLimit = 0;
    for (const [date, value] of dateTotals) {
      const within = limit == null || isTargetMet(value, limit, "at_most");
      if (within) daysWithinLimit += 1;
      const previous = screenDayStatus.get(date);
      screenDayStatus.set(date, within ? (previous ?? true) : false);
    }
    screenTimeRows.push({
      id: tracker.id,
      name: tracker.name,
      color,
      unit: tracker.unit,
      kind: tracker.kind,
      limit,
      total,
      daysLogged: dateTotals.size,
      daysWithinLimit,
      points: buckets.map((bucket, index) => ({
        label: bucket.label,
        full: bucket.full,
        value: round2(bucketValues[index]),
      })),
    });
  });
  let screenDaysWithinLimit = 0;
  for (const within of screenDayStatus.values()) {
    if (within) screenDaysWithinLimit += 1;
  }

  return {
    activityHeatmap,
    trackers: trackersResult,
    streaks: streaksResult,
    badminton,
    screenTime: {
      trackers: screenTimeRows,
      daysLogged: screenDayStatus.size,
      daysWithinLimit: screenDaysWithinLimit,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Body                                                                       */
/* -------------------------------------------------------------------------- */

async function getBodyAnalytics(range: AnalyticsRange): Promise<BodyAnalytics> {
  const db = await getDb();
  const [rows, targets, entries] = await Promise.all([
    listBodyMetrics(),
    getBodyTargets(),
    db
      .select({ date: dailyEntries.date, mood: dailyEntries.mood, energy: dailyEntries.energy })
      .from(dailyEntries)
      .where(
        and(
          gte(dailyEntries.date, range.start),
          lte(dailyEntries.date, range.end),
          isNotNull(dailyEntries.mood),
        ),
      ),
  ]);

  const allWeight = buildWeightSeries(rows);
  const weightPoints = allWeight
    .filter((point) => point.date >= range.start && point.date <= range.end)
    .map((point) => {
      return {
        label: formatDayMonth(point.date),
        full: formatDate(point.date, "short"),
        date: point.date,
        weight: point.weight,
        movingAvg: point.movingAvg,
      };
    });
  const latestWeight =
    weightPoints.length > 0 ? weightPoints[weightPoints.length - 1].weight : null;
  const weightChange =
    weightPoints.length >= 2
      ? round2(weightPoints[weightPoints.length - 1].weight - weightPoints[0].weight)
      : null;

  const measurementKeys = ["bodyFat", "waist", "chest", "arm"] as const;
  const measurements = measurementKeys.map((metric) => {
    const config = BODY_METRIC_FIELDS[metric];
    const points: { label: string; full: string; value: number }[] = [];
    for (const row of rows) {
      if (row.date < range.start || row.date > range.end) continue;
      const raw = row[config.column];
      if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
      points.push({ label: formatDayMonth(row.date), full: formatDate(row.date), value: raw });
    }
    const latest = points.length > 0 ? points[points.length - 1].value : null;
    const change =
      points.length >= 2 ? round2(points[points.length - 1].value - points[0].value) : null;
    return {
      metric,
      label: config.label,
      unit: config.unit,
      points,
      latest,
      target: targets[metric] ?? null,
      change,
    };
  });

  const sleepByDate = new Map<string, number>();
  for (const row of rows) {
    if (row.date < range.start || row.date > range.end) continue;
    if (typeof row.sleepHours === "number" && Number.isFinite(row.sleepHours)) {
      sleepByDate.set(row.date, row.sleepHours);
    }
  }
  const sleepMoodPoints: BodyAnalytics["sleepMood"]["points"] = [];
  for (const entry of entries) {
    if (entry.mood == null) continue;
    const sleep = sleepByDate.get(entry.date);
    if (sleep == null) continue;
    sleepMoodPoints.push({
      date: entry.date,
      sleepHours: sleep,
      mood: entry.mood,
      energy: entry.energy,
    });
  }
  sleepMoodPoints.sort((a, b) => a.date.localeCompare(b.date));
  const correlation = pearson(
    sleepMoodPoints.map((point) => point.sleepHours),
    sleepMoodPoints.map((point) => point.mood),
  );
  let sleepHint: string | null = null;
  if (sleepMoodPoints.length > 0) {
    const high = sleepMoodPoints.filter((point) => point.sleepHours >= 7);
    const low = sleepMoodPoints.filter((point) => point.sleepHours < 7);
    if (high.length >= 2 && low.length >= 2) {
      const highAvg = high.reduce((sum, point) => sum + point.mood, 0) / high.length;
      const lowAvg = low.reduce((sum, point) => sum + point.mood, 0) / low.length;
      const diff = highAvg - lowAvg;
      if (Math.abs(diff) >= 0.15) {
        sleepHint = `Mood averages ${Math.abs(diff).toFixed(1)} ${diff > 0 ? "higher" : "lower"} after 7+ hours of sleep (${highAvg.toFixed(1)} vs ${lowAvg.toFixed(1)}).`;
      }
    }
    if (!sleepHint && correlation != null && Math.abs(correlation) >= 0.25) {
      sleepHint = `Sleep and mood ${correlation > 0 ? "move together" : "move in opposite directions"} (r = ${correlation.toFixed(2)}).`;
    }
    if (!sleepHint) sleepHint = "No clear sleep–mood pattern yet — keep logging both.";
  }

  return {
    weight: {
      points: weightPoints,
      target: targets.weight ?? null,
      latest: latestWeight,
      change: weightChange,
    },
    measurements,
    sleepMood: {
      points: sleepMoodPoints,
      correlation: correlation != null ? round2(correlation) : null,
      hint: sleepHint,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Learning                                                                   */
/* -------------------------------------------------------------------------- */

async function getLearningAnalytics(
  range: AnalyticsRange,
  today: ISODate,
): Promise<LearningAnalytics> {
  const db = await getDb();
  const year = yearOf(today);
  const [fields, sessions, items, heatRows] = await Promise.all([
    listLearningFields(),
    db
      .select({
        date: learningSessions.date,
        minutes: learningSessions.minutes,
        fieldId: learningSessions.fieldId,
        itemId: learningSessions.itemId,
      })
      .from(learningSessions)
      .where(and(gte(learningSessions.date, range.start), lte(learningSessions.date, range.end))),
    db
      .select({
        id: learningItems.id,
        fieldId: learningItems.fieldId,
        title: learningItems.title,
        type: learningItems.type,
        status: learningItems.status,
        finishedAt: learningItems.finishedAt,
      })
      .from(learningItems),
    db
      .select({
        date: learningSessions.date,
        minutes: sql<number>`coalesce(sum(${learningSessions.minutes}), 0)`,
      })
      .from(learningSessions)
      .where(
        and(
          gte(learningSessions.date, `${year}-01-01`),
          lte(learningSessions.date, `${year}-12-31`),
        ),
      )
      .groupBy(learningSessions.date),
  ]);

  const fieldById = new Map(fields.map((field) => [field.id, field]));
  const itemFieldById = new Map(items.map((item) => [item.id, item.fieldId]));
  const bucketKind: BucketKind = range.days <= 10 ? "day" : "week";
  const buckets = buildBuckets_for(range, bucketKind);
  const lookup = buildBucketLookup(buckets, range);
  const indexMap = bucketIndex(buckets);

  const minutesByField = new Map<string, number>();
  const byFieldBucket = new Map<string, number[]>();
  const activeDates = new Set<string>();
  let totalMinutes = 0;
  for (const session of sessions) {
    const fieldId = session.fieldId ?? (session.itemId ? itemFieldById.get(session.itemId) : null);
    if (!fieldId) continue;
    const minutes = Number(session.minutes ?? 0);
    if (!(minutes > 0)) continue;
    totalMinutes += minutes;
    activeDates.add(session.date);
    minutesByField.set(fieldId, (minutesByField.get(fieldId) ?? 0) + minutes);
    let values = byFieldBucket.get(fieldId);
    if (!values) {
      values = new Array<number>(buckets.length).fill(0);
      byFieldBucket.set(fieldId, values);
    }
    const key = lookup.get(session.date);
    const idx = key ? indexMap.get(key) : undefined;
    if (idx != null) values[idx] += minutes;
  }

  const sortedFields = [...minutesByField.entries()].sort((a, b) => b[1] - a[1]);
  const topFields = sortedFields.slice(0, 5);
  const restFields = sortedFields.slice(5);
  const series = topFields.map(([fieldId]) => {
    const field = fieldById.get(fieldId);
    return {
      key: fieldId,
      name: field?.name ?? "Field",
      color: areaColorVar(field?.color ?? "gray"),
    };
  });
  const includeOther = restFields.length > 0;
  if (includeOther) {
    series.push({ key: "other", name: "Other", color: areaColorVar("gray") });
  }

  const weeklyPoints =
    totalMinutes > 0
      ? buckets.map((bucket, index) => {
          const point: SeriesPoint = {
            label: bucket.label,
            full: bucket.full,
          };
          for (const [fieldId] of topFields) {
            point[fieldId] = round2((byFieldBucket.get(fieldId)?.[index] ?? 0) / 60);
          }
          if (includeOther) {
            let otherMinutes = 0;
            for (const [fieldId] of restFields) {
              otherMinutes += byFieldBucket.get(fieldId)?.[index] ?? 0;
            }
            point.other = round2(otherMinutes / 60);
          }
          return point;
        })
      : [];

  const finished = items
    .filter(
      (item) =>
        item.status === "completed" &&
        item.finishedAt &&
        item.finishedAt >= range.start &&
        item.finishedAt <= range.end,
    )
    .map((item) => {
      const field = fieldById.get(item.fieldId);
      return {
        id: item.id,
        date: item.finishedAt as ISODate,
        title: item.title,
        fieldName: field?.name ?? "Unfiled",
        fieldColor: areaColorVar(field?.color ?? "gray"),
        type: item.type,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    totalMinutes,
    totalHours: round1(totalMinutes / 60),
    finishedCount: finished.length,
    activeDays: activeDates.size,
    weekly: {
      points: weeklyPoints,
      fields: series,
    },
    heatmap: {
      year,
      data: heatRows
        .map((row) => ({ date: row.date, value: Number(row.minutes ?? 0) }))
        .filter((row) => row.value > 0),
    },
    finished,
  };
}

/* -------------------------------------------------------------------------- */
/* Finance                                                                    */
/* -------------------------------------------------------------------------- */

function resolveBudgetMonth(range: AnalyticsRange, today: ISODate): ISOMonth {
  const currentMonth = toISOMonth(today);
  const startMonth = toISOMonth(range.start);
  const endMonth = toISOMonth(range.end);
  if (currentMonth >= startMonth && currentMonth <= endMonth) return currentMonth;
  return endMonth;
}

async function getFinanceAnalytics(
  range: AnalyticsRange,
  today: ISODate,
): Promise<FinanceAnalytics> {
  const db = await getDb();
  const buckets = buildBuckets_for(range, range.bucket);
  const lookup = buildBucketLookup(buckets, range);
  const indexMap = bucketIndex(buckets);
  const earlierStart = range.compare ? range.previous.start : range.start;
  const budgetMonth = resolveBudgetMonth(range, today);

  const [txRows, categoryRows, budgetRows, txAllUpToEnd, savingsAllUpToEnd] = await Promise.all([
    db
      .select({
        date: transactions.date,
        type: transactions.type,
        total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      })
      .from(transactions)
      .where(and(gte(transactions.date, earlierStart), lte(transactions.date, range.end)))
      .groupBy(transactions.date, transactions.type),
    getCategoryBreakdown(range, "expense"),
    getBudgetVsActual(budgetMonth),
    db
      .select({
        date: transactions.date,
        type: transactions.type,
        total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      })
      .from(transactions)
      .where(lte(transactions.date, range.end))
      .groupBy(transactions.date, transactions.type),
    db
      .select({
        date: savingsEntries.date,
        total: sql<number>`coalesce(sum(${savingsEntries.amountPaise}), 0)`,
      })
      .from(savingsEntries)
      .where(lte(savingsEntries.date, range.end))
      .groupBy(savingsEntries.date),
  ]);

  const sparkIncome = new Array<number>(buckets.length).fill(0);
  const sparkExpense = new Array<number>(buckets.length).fill(0);
  let incomeCurrent = 0;
  let expenseCurrent = 0;
  let incomePrevious = 0;
  let expensePrevious = 0;
  for (const row of txRows) {
    const amount = Number(row.total ?? 0);
    if (row.date >= range.start && row.date <= range.end) {
      if (row.type === "income") incomeCurrent += amount;
      else expenseCurrent += amount;
      const key = lookup.get(row.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) {
        if (row.type === "income") sparkIncome[idx] += amount;
        else sparkExpense[idx] += amount;
      }
    } else if (
      range.compare &&
      row.date >= range.previous.start &&
      row.date <= range.previous.end
    ) {
      if (row.type === "income") incomePrevious += amount;
      else expensePrevious += amount;
    }
  }
  const netCurrent = incomeCurrent - expenseCurrent;
  const netPrevious = incomePrevious - expensePrevious;
  const savingsRate = incomeCurrent > 0 ? round1((netCurrent / incomeCurrent) * 100) : null;
  const previousSavingsRate =
    incomePrevious > 0 ? round1((netPrevious / incomePrevious) * 100) : null;

  const cashflowPoints = buckets.map((bucket, index) => ({
    label: bucket.label,
    full: bucket.full,
    incomePaise: sparkIncome[index],
    expensePaise: sparkExpense[index],
  }));
  const savingsRatePoints = buckets.map((bucket, index) => {
    const income = sparkIncome[index];
    const expense = sparkExpense[index];
    return {
      label: bucket.label,
      full: bucket.full,
      rate: income > 0 ? round1(((income - expense) / income) * 100) : null,
    };
  });

  const netWorthPoints: FinanceAnalytics["netWorth"]["points"] = [];
  if (range.bucket === "month") {
    const [monthlyTotals, savingsCurve] = await Promise.all([
      getMonthlyTotals(range),
      getSavingsCurve(range),
    ]);
    let carryInNet = 0;
    for (const row of txAllUpToEnd) {
      if (row.date >= range.start) continue;
      const amount = Number(row.total ?? 0);
      carryInNet += row.type === "income" ? amount : -amount;
    }
    const monthlyByKey = new Map(monthlyTotals.map((row) => [row.month, row]));
    const savingsByKey = new Map(savingsCurve.map((row) => [row.month, row]));
    let runningNet = carryInNet;
    for (const bucket of buckets) {
      const monthly = monthlyByKey.get(bucket.key);
      runningNet += monthly ? monthly.net : 0;
      netWorthPoints.push({
        label: bucket.label,
        full: bucket.full,
        netWorthPaise: runningNet,
        savingsPaise: savingsByKey.get(bucket.key)?.totalPaise ?? 0,
      });
    }
  } else {
    let carryInNet = 0;
    const bucketNet = new Array<number>(buckets.length).fill(0);
    const bucketSavings = new Array<number>(buckets.length).fill(0);
    for (const row of txAllUpToEnd) {
      const amount = Number(row.total ?? 0);
      const signed = row.type === "income" ? amount : -amount;
      if (row.date < range.start) {
        carryInNet += signed;
      } else if (row.date <= range.end) {
        const key = lookup.get(row.date);
        const idx = key ? indexMap.get(key) : undefined;
        if (idx != null) bucketNet[idx] += signed;
      }
    }
    let savingsCarryIn = 0;
    for (const row of savingsAllUpToEnd) {
      const amount = Number(row.total ?? 0);
      if (row.date < range.start) savingsCarryIn += amount;
      else if (row.date <= range.end) {
        const key = lookup.get(row.date);
        const idx = key ? indexMap.get(key) : undefined;
        if (idx != null) bucketSavings[idx] += amount;
      }
    }
    let runningNet = carryInNet;
    let runningSavings = savingsCarryIn;
    buckets.forEach((bucket, index) => {
      runningNet += bucketNet[index];
      runningSavings += bucketSavings[index];
      netWorthPoints.push({
        label: bucket.label,
        full: bucket.full,
        netWorthPaise: runningNet,
        savingsPaise: runningSavings,
      });
    });
  }

  return {
    tiles: {
      incomePaise: incomeCurrent,
      expensePaise: expenseCurrent,
      netPaise: netCurrent,
      savingsRate,
      previousIncomePaise: incomePrevious,
      previousExpensePaise: expensePrevious,
      previousNetPaise: netPrevious,
      previousSavingsRate,
      sparkIncome,
      sparkExpense,
      sparkNet: buckets.map((_, index) => sparkIncome[index] - sparkExpense[index]),
    },
    cashflow: {
      points: cashflowPoints,
      bucket: range.bucket,
    },
    netWorth: { points: netWorthPoints },
    categories: {
      rows: categoryRows,
      totalPaise: categoryRows.reduce((sum, row) => sum + row.total, 0),
    },
    budgets: {
      month: budgetMonth,
      rows: budgetRows,
      limitPaise: budgetRows.reduce((sum, row) => sum + row.limitPaise, 0),
      spentPaise: budgetRows.reduce((sum, row) => sum + row.spentPaise, 0),
    },
    savingsRate: { points: savingsRatePoints },
  };
}

/* -------------------------------------------------------------------------- */
/* Gym                                                                        */
/* -------------------------------------------------------------------------- */

function prUnit(metric: string): string {
  if (metric === "weight") return "kg";
  if (metric === "reps") return "reps";
  if (metric === "duration") return "s";
  if (metric === "distance") return "km";
  return "";
}

async function getGymAnalytics(range: AnalyticsRange): Promise<GymAnalytics> {
  const db = await getDb();
  const buckets = buildBuckets_for(range, range.bucket);
  const lookup = buildBucketLookup(buckets, range);
  const indexMap = bucketIndex(buckets);
  const trainingBucketKind: BucketKind = "week";
  const trainingBuckets = buildBuckets_for(range, trainingBucketKind);
  const trainingLookup = buildBucketLookup(trainingBuckets, range);
  const trainingIndex = bucketIndex(trainingBuckets);
  const rangeEndTs = startTimestamp(addDays(range.end, 1));
  const earlierStart = range.compare ? range.previous.start : range.start;

  const [xpRows, workoutRows, volumeRows, prRows, questRows] = await Promise.all([
    db
      .select({ date: istDate(xpEvents.ts), xp: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
      .from(xpEvents)
      .where(and(eq(xpEvents.module, "gym"), lt(xpEvents.ts, rangeEndTs)))
      .groupBy(istDate(xpEvents.ts)),
    db
      .select({ date: workouts.date, durationMin: workouts.durationMin })
      .from(workouts)
      .where(and(gte(workouts.date, earlierStart), lte(workouts.date, range.end))),
    db
      .select({
        date: workouts.date,
        muscleGroup: exercises.muscleGroup,
        volume: sql<number>`coalesce(sum(coalesce(${workoutSets.weightKg}, 0) * coalesce(${workoutSets.reps}, 0)), 0)`,
      })
      .from(workoutSets)
      .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id))
      .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
      .where(
        and(
          gte(workouts.date, range.start),
          lte(workouts.date, range.end),
          isNotNull(workoutSets.weightKg),
          isNotNull(workoutSets.reps),
        ),
      )
      .groupBy(workouts.date, exercises.muscleGroup),
    db
      .select({
        id: personalRecords.id,
        date: personalRecords.date,
        metric: personalRecords.metric,
        value: personalRecords.value,
        exercise: exercises.name,
        muscleGroup: exercises.muscleGroup,
      })
      .from(personalRecords)
      .innerJoin(exercises, eq(personalRecords.exerciseId, exercises.id))
      .where(and(gte(personalRecords.date, range.start), lte(personalRecords.date, range.end)))
      .orderBy(personalRecords.date, personalRecords.createdAt),
    db
      .select({
        date: quests.date,
        status: quests.status,
        count: sql<number>`count(*)`,
      })
      .from(quests)
      .where(and(gte(quests.date, range.start), lte(quests.date, range.end)))
      .groupBy(quests.date, quests.status),
  ]);

  let totalBefore = 0;
  let xpEarned = 0;
  let previousXp = 0;
  const bucketXp = new Array<number>(buckets.length).fill(0);
  let totalAtEnd = 0;
  for (const row of xpRows) {
    if (!row.date) continue;
    const xp = Number(row.xp ?? 0);
    if (row.date < range.start) totalBefore += xp;
    else if (row.date <= range.end) {
      totalAtEnd += xp;
      xpEarned += xp;
      const key = lookup.get(row.date);
      const idx = key ? indexMap.get(key) : undefined;
      if (idx != null) bucketXp[idx] += xp;
    } else if (
      range.compare &&
      row.date >= range.previous.start &&
      row.date <= range.previous.end
    ) {
      previousXp += xp;
    }
  }
  let runningTotal = totalBefore;
  const xpPoints = buckets.map((bucket, index) => {
    runningTotal += bucketXp[index];
    return {
      label: bucket.label,
      full: bucket.full,
      xp: bucketXp[index],
      totalXp: runningTotal,
      level: levelFromXp(runningTotal).level,
    };
  });
  const xpTotalAtRangeEnd = totalBefore + totalAtEnd;
  const levelInfo = levelFromXp(xpTotalAtRangeEnd);

  const bucketSessions = new Array<number>(trainingBuckets.length).fill(0);
  const bucketMinutes = new Array<number>(trainingBuckets.length).fill(0);
  let sessions = 0;
  let previousSessions = 0;
  let durationMin = 0;
  for (const row of workoutRows) {
    const minutes = Number(row.durationMin ?? 0);
    if (row.date >= range.start && row.date <= range.end) {
      sessions += 1;
      durationMin += minutes;
      const key = trainingLookup.get(row.date);
      const idx = key ? trainingIndex.get(key) : undefined;
      if (idx != null) {
        bucketSessions[idx] += 1;
        bucketMinutes[idx] += minutes;
      }
    } else if (
      range.compare &&
      row.date >= range.previous.start &&
      row.date <= range.previous.end
    ) {
      previousSessions += 1;
    }
  }
  const sessionPoints = trainingBuckets.map((bucket, index) => ({
    label: bucket.label,
    full: bucket.full,
    sessions: bucketSessions[index],
    minutes: bucketMinutes[index],
  }));

  const volumeBucketKind: BucketKind = "week";
  const volumeBuckets = buildBuckets_for(range, volumeBucketKind);
  const volumeLookup = buildBucketLookup(volumeBuckets, range);
  const volumeIndex = bucketIndex(volumeBuckets);
  const muscleTotals = new Map<string, number>();
  const muscleBucket = new Map<string, number[]>();
  for (const row of volumeRows) {
    const volume = Number(row.volume ?? 0);
    if (!(volume > 0)) continue;
    muscleTotals.set(row.muscleGroup, (muscleTotals.get(row.muscleGroup) ?? 0) + volume);
    let values = muscleBucket.get(row.muscleGroup);
    if (!values) {
      values = new Array<number>(volumeBuckets.length).fill(0);
      muscleBucket.set(row.muscleGroup, values);
    }
    const key = volumeLookup.get(row.date);
    const idx = key ? volumeIndex.get(key) : undefined;
    if (idx != null) values[idx] += volume;
  }
  const sortedMuscles = [...muscleTotals.entries()].sort((a, b) => b[1] - a[1]);
  const topMuscles = sortedMuscles.slice(0, 5).map(([key]) => key);
  const otherMuscles = sortedMuscles.slice(5).map(([key]) => key);
  const muscleSeries = topMuscles.map((key) => ({
    key,
    name: key.replace(/_/g, " "),
    color: muscleColorValue(key),
  }));
  if (otherMuscles.length > 0) {
    muscleSeries.push({ key: "other", name: "other", color: "var(--area-gray)" });
  }
  const volumePoints =
    topMuscles.length > 0
      ? volumeBuckets.map((bucket, index) => {
          const point: SeriesPoint = {
            label: bucket.label,
            full: bucket.full,
          };
          for (const key of topMuscles) {
            point[key] = Math.round(muscleBucket.get(key)?.[index] ?? 0);
          }
          if (otherMuscles.length > 0) {
            let other = 0;
            for (const key of otherMuscles) {
              other += muscleBucket.get(key)?.[index] ?? 0;
            }
            point.other = Math.round(other);
          }
          return point;
        })
      : [];

  const prs = prRows.map((row) => ({
    id: row.id,
    date: row.date,
    exercise: row.exercise,
    muscleGroup: row.muscleGroup,
    metric: row.metric,
    value: Number(row.value),
    unitLabel: prUnit(row.metric),
    total: prRows.length,
  }));

  const bucketCleared = new Array<number>(buckets.length).fill(0);
  const bucketFailed = new Array<number>(buckets.length).fill(0);
  let questCleared = 0;
  let questFailed = 0;
  let questActive = 0;
  for (const row of questRows) {
    const count = Number(row.count ?? 0);
    const key = lookup.get(row.date);
    const idx = key ? indexMap.get(key) : undefined;
    if (row.status === "cleared") {
      questCleared += count;
      if (idx != null) bucketCleared[idx] += count;
    } else if (row.status === "failed") {
      questFailed += count;
      if (idx != null) bucketFailed[idx] += count;
    } else {
      questActive += count;
    }
  }
  const resolved = questCleared + questFailed;
  const questRate = resolved > 0 ? Math.round((questCleared / resolved) * 100) : null;
  const questPoints = buckets.map((bucket, index) => {
    const cleared = bucketCleared[index];
    const failed = bucketFailed[index];
    const total = cleared + failed;
    return {
      label: bucket.label,
      full: bucket.full,
      cleared,
      failed,
      rate: total > 0 ? Math.round((cleared / total) * 100) : null,
    };
  });

  return {
    tiles: {
      sessions,
      durationMin,
      previousSessions,
      xpEarned,
      previousXp,
      totalXp: xpTotalAtRangeEnd,
      level: levelInfo.level,
      rank: levelInfo.rank,
      questCleared,
      questResolved: resolved,
      questRate,
    },
    xp: { points: xpPoints },
    volume: { points: volumePoints, series: muscleSeries },
    sessions: { points: sessionPoints },
    prs,
    quests: {
      points: questPoints,
      cleared: questCleared,
      failed: questFailed,
      active: questActive,
      rate: questRate,
    },
  };
}

function muscleColorValue(group: string): string {
  const map: Record<string, string> = {
    chest: "var(--accent)",
    back: "var(--area-blue)",
    legs: "var(--area-orange)",
    shoulders: "var(--area-purple)",
    arms: "var(--area-pink)",
    core: "var(--area-green)",
    cardio: "var(--area-yellow)",
    full_body: "var(--area-red)",
    mobility: "var(--area-brown)",
  };
  return map[group] ?? "var(--area-gray)";
}

/* -------------------------------------------------------------------------- */
/* Mood                                                                       */
/* -------------------------------------------------------------------------- */

async function getMoodAnalytics(range: AnalyticsRange): Promise<MoodAnalytics> {
  const db = await getDb();
  const trendKind: BucketKind = range.days <= 10 ? "day" : "week";
  const buckets = buildBuckets_for(range, trendKind);
  const weeklyBuckets = buildBuckets_for(range, "week");
  const lookup = buildBucketLookup(buckets, range);
  const weeklyLookup = buildBucketLookup(weeklyBuckets, range);
  const indexMap = bucketIndex(buckets);
  const weeklyIndex = bucketIndex(weeklyBuckets);

  const [entryRows, workoutDateRows, bodyRows] = await Promise.all([
    db
      .select({
        date: dailyEntries.date,
        mood: dailyEntries.mood,
        energy: dailyEntries.energy,
      })
      .from(dailyEntries)
      .where(
        and(
          gte(dailyEntries.date, range.start),
          lte(dailyEntries.date, range.end),
          or(isNotNull(dailyEntries.mood), isNotNull(dailyEntries.energy)),
        ),
      ),
    db
      .selectDistinct({ date: workouts.date })
      .from(workouts)
      .where(and(gte(workouts.date, range.start), lte(workouts.date, range.end))),
    db
      .select({ date: bodyMetrics.date, sleepHours: bodyMetrics.sleepHours })
      .from(bodyMetrics)
      .where(
        and(
          gte(bodyMetrics.date, range.start),
          lte(bodyMetrics.date, range.end),
          isNotNull(bodyMetrics.sleepHours),
        ),
      ),
  ]);

  const moodSum = new Array<number>(buckets.length).fill(0);
  const moodCount = new Array<number>(buckets.length).fill(0);
  const energySum = new Array<number>(buckets.length).fill(0);
  const energyCount = new Array<number>(buckets.length).fill(0);
  const weeklyMoodSum = new Array<number>(weeklyBuckets.length).fill(0);
  const weeklyMoodCount = new Array<number>(weeklyBuckets.length).fill(0);
  const weeklyEnergySum = new Array<number>(weeklyBuckets.length).fill(0);
  const weeklyEnergyCount = new Array<number>(weeklyBuckets.length).fill(0);

  let totalMood = 0;
  let totalMoodCount = 0;
  let totalEnergy = 0;
  let totalEnergyCount = 0;
  let bestDay: MoodAnalytics["bestDay"] = null;
  let worstDay: MoodAnalytics["worstDay"] = null;
  const weekdayMoodSum = new Array<number>(7).fill(0);
  const weekdayMoodCount = new Array<number>(7).fill(0);
  const weekdayEnergySum = new Array<number>(7).fill(0);
  const weekdayEnergyCount = new Array<number>(7).fill(0);
  const entriesByDate = new Map<string, { mood: number | null; energy: number | null }>();

  for (const entry of entryRows) {
    entriesByDate.set(entry.date, { mood: entry.mood, energy: entry.energy });
    const bucketKey = lookup.get(entry.date);
    const idx = bucketKey ? indexMap.get(bucketKey) : undefined;
    if (idx != null) {
      if (entry.mood != null) {
        moodSum[idx] += entry.mood;
        moodCount[idx] += 1;
      }
      if (entry.energy != null) {
        energySum[idx] += entry.energy;
        energyCount[idx] += 1;
      }
    }
    const wKey = weeklyLookup.get(entry.date);
    const wIdx = wKey ? weeklyIndex.get(wKey) : undefined;
    if (wIdx != null) {
      if (entry.mood != null) {
        weeklyMoodSum[wIdx] += entry.mood;
        weeklyMoodCount[wIdx] += 1;
      }
      if (entry.energy != null) {
        weeklyEnergySum[wIdx] += entry.energy;
        weeklyEnergyCount[wIdx] += 1;
      }
    }
    if (entry.mood != null) {
      totalMood += entry.mood;
      totalMoodCount += 1;
      if (!bestDay || entry.mood > bestDay.mood) {
        bestDay = { date: entry.date, mood: entry.mood, energy: entry.energy };
      }
      if (!worstDay || entry.mood < worstDay.mood) {
        worstDay = { date: entry.date, mood: entry.mood, energy: entry.energy };
      }
      const wd = weekdayIndexMondayFirst(entry.date);
      weekdayMoodSum[wd] += entry.mood;
      weekdayMoodCount[wd] += 1;
    }
    if (entry.energy != null) {
      totalEnergy += entry.energy;
      totalEnergyCount += 1;
      const wd = weekdayIndexMondayFirst(entry.date);
      weekdayEnergySum[wd] += entry.energy;
      weekdayEnergyCount[wd] += 1;
    }
  }

  const hasEntries = entryRows.length > 0;
  const trendPoints = hasEntries
    ? buckets.map((bucket, index) => ({
        label: bucket.label,
        full: bucket.full,
        mood: moodCount[index] > 0 ? round2(moodSum[index] / moodCount[index]) : null,
        energy: energyCount[index] > 0 ? round2(energySum[index] / energyCount[index]) : null,
      }))
    : [];
  const weeklyPoints = hasEntries
    ? weeklyBuckets.map((bucket, index) => ({
        label: bucket.label,
        full: bucket.full,
        mood:
          weeklyMoodCount[index] > 0 ? round2(weeklyMoodSum[index] / weeklyMoodCount[index]) : null,
        energy:
          weeklyEnergyCount[index] > 0
            ? round2(weeklyEnergySum[index] / weeklyEnergyCount[index])
            : null,
      }))
    : [];

  const weekdays = WEEKDAY_LABELS.map((day, index) => ({
    day,
    avgMood:
      weekdayMoodCount[index] > 0 ? round2(weekdayMoodSum[index] / weekdayMoodCount[index]) : null,
    avgEnergy:
      weekdayEnergyCount[index] > 0
        ? round2(weekdayEnergySum[index] / weekdayEnergyCount[index])
        : null,
    entries: weekdayMoodCount[index],
  }));

  const hints: string[] = [];
  const workoutDates = new Set(workoutDateRows.map((row) => row.date));
  if (totalMoodCount >= 4) {
    let gymMoodSum = 0;
    let gymMoodCount = 0;
    let restMoodSum = 0;
    let restMoodCount = 0;
    for (const [date, entry] of entriesByDate) {
      if (entry.mood == null) continue;
      if (workoutDates.has(date)) {
        gymMoodSum += entry.mood;
        gymMoodCount += 1;
      } else {
        restMoodSum += entry.mood;
        restMoodCount += 1;
      }
    }
    if (gymMoodCount >= 2 && restMoodCount >= 2) {
      const gymAvg = gymMoodSum / gymMoodCount;
      const restAvg = restMoodSum / restMoodCount;
      const diff = gymAvg - restAvg;
      if (Math.abs(diff) >= 0.15) {
        hints.push(
          `Mood is ${Math.abs(diff).toFixed(1)} ${diff > 0 ? "higher" : "lower"} on gym days (${gymAvg.toFixed(1)} vs ${restAvg.toFixed(1)}).`,
        );
      }
    }
  }
  const sleepByDate = new Map(
    bodyRows
      .filter((row) => row.sleepHours != null)
      .map((row) => [row.date, Number(row.sleepHours)]),
  );
  const highSleep: number[] = [];
  const lowSleep: number[] = [];
  for (const [date, entry] of entriesByDate) {
    if (entry.mood == null) continue;
    const sleep = sleepByDate.get(date);
    if (sleep == null) continue;
    if (sleep >= 7) highSleep.push(entry.mood);
    else lowSleep.push(entry.mood);
  }
  if (highSleep.length >= 2 && lowSleep.length >= 2) {
    const highAvg = highSleep.reduce((sum, v) => sum + v, 0) / highSleep.length;
    const lowAvg = lowSleep.reduce((sum, v) => sum + v, 0) / lowSleep.length;
    const diff = highAvg - lowAvg;
    if (Math.abs(diff) >= 0.15) {
      hints.push(
        `Mood is ${Math.abs(diff).toFixed(1)} ${diff > 0 ? "higher" : "lower"} after 7+ hours of sleep.`,
      );
    }
  }
  const bestWeekday = weekdays
    .filter((day) => day.entries >= 2 && day.avgMood != null)
    .sort((a, b) => (b.avgMood ?? 0) - (a.avgMood ?? 0))[0];
  if (bestWeekday) {
    hints.push(
      `Mood tends to peak on ${bestWeekday.day}s (${bestWeekday.avgMood?.toFixed(1)} average).`,
    );
  }

  return {
    trend: {
      points: trendPoints,
      bucket: trendKind,
      avgMood: totalMoodCount > 0 ? round2(totalMood / totalMoodCount) : null,
      avgEnergy: totalEnergyCount > 0 ? round2(totalEnergy / totalEnergyCount) : null,
      entries: entryRows.length,
    },
    weekly: { points: weeklyPoints },
    bestDay,
    worstDay,
    weekdays,
    hints: hints.slice(0, 3),
  };
}

/* -------------------------------------------------------------------------- */
/* Entry point                                                                */
/* -------------------------------------------------------------------------- */

export async function getAnalyticsData(params: AnalyticsSearchParams): Promise<AnalyticsPageData> {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const range = resolveAnalyticsRange(params, today);
  const tab = parseAnalyticsTab(params.tab);

  if (tab === "overview") {
    const snapshotPromise = getPlanningSnapshot();
    const [snapshot, mood, heatmap] = await Promise.all([
      snapshotPromise,
      getMoodAnalytics(range),
      getActivityHeatmap(yearOf(today)),
    ]);
    const [overview, goals] = await Promise.all([
      getOverview(range, today, snapshot),
      getGoalsAnalytics(range, today, snapshot),
    ]);
    return {
      range,
      tab,
      overview,
      goals,
      activityHeatmap: heatmap,
      mood,
    };
  }

  if (tab === "goals") {
    const snapshot = await getPlanningSnapshot();
    return {
      range,
      tab,
      goals: await getGoalsAnalytics(range, today, snapshot),
    };
  }

  if (tab === "habits") {
    const habits = await getHabitsAnalytics(range, today);
    return { range, tab, habits, activityHeatmap: habits.activityHeatmap };
  }

  if (tab === "body") {
    return { range, tab, body: await getBodyAnalytics(range) };
  }

  if (tab === "learning") {
    return { range, tab, learning: await getLearningAnalytics(range, today) };
  }

  if (tab === "finance") {
    return { range, tab, finance: await getFinanceAnalytics(range, today) };
  }

  if (tab === "gym") {
    return { range, tab, gym: await getGymAnalytics(range) };
  }

  return { range, tab, mood: await getMoodAnalytics(range) };
}
