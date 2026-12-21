import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import {
  addDays,
  diffDays,
  formatInTimeZone,
  monthPeriod,
  quarterOf,
  quarterPeriod,
  startOfDayTimestamp,
  todayISO,
  weekPeriod,
  yearOf,
  yearPeriod,
  type ISODate,
  type Period,
} from "@/lib/dates";
import { levelFromXp } from "@/lib/xp";
import { getDb } from "@/server/db/context";
import {
  areas,
  bodyMetrics,
  goals,
  learningSessions,
  savingsEntries,
  tasks,
  trackerLogs,
  trackers,
  transactions,
  vision,
  workouts,
  xpEvents,
  type Area,
  type Goal,
  type GoalLevel,
  type GoalStatus,
  type Task,
} from "@/server/db/schema";
import { award } from "@/server/gamification/award";

export type MetricContext = {
  goal: Goal;
  period: Period;
  asOf?: ISODate;
};

export type MetricResolver = (context: MetricContext) => Promise<number | null>;

export type MetricResolution = {
  value: number | null;
  /** True when a bound tracker or other source no longer exists. */
  missing: boolean;
};

function effectiveEnd(context: MetricContext): ISODate {
  const end = context.asOf && context.asOf < context.period.end ? context.asOf : context.period.end;
  return end < context.period.start ? context.period.start : end;
}

function dayAfter(date: ISODate): Date {
  return new Date(startOfDayTimestamp(addDays(date, 1)));
}

export const metricResolvers: Record<string, MetricResolver> = {
  "gym.sessions.count": async (context) => {
    const db = await getDb();
    const end = effectiveEnd(context);
    const [row] = await db
      .select({ total: sql<number>`count(*)` })
      .from(workouts)
      .where(and(gte(workouts.date, context.period.start), lte(workouts.date, end)));
    return Number(row?.total ?? 0);
  },

  "gym.level": async (context) => {
    const db = await getDb();
    const end = effectiveEnd(context);
    const [row] = await db
      .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
      .from(xpEvents)
      .where(lte(xpEvents.ts, dayAfter(end)));
    return levelFromXp(Number(row?.total ?? 0)).level;
  },

  "finance.savings.total": async (context) => {
    const db = await getDb();
    const end = effectiveEnd(context);
    const [row] = await db
      .select({ total: sql<number>`coalesce(sum(${savingsEntries.amountPaise}), 0)` })
      .from(savingsEntries)
      .where(lte(savingsEntries.date, end));
    return Math.round(Number(row?.total ?? 0) / 100);
  },

  "finance.expense.month": async (context) => {
    const db = await getDb();
    const end = effectiveEnd(context);
    const [row] = await db
      .select({ total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)` })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "expense"),
          gte(transactions.date, context.period.start),
          lte(transactions.date, end),
        ),
      );
    return Math.round(Number(row?.total ?? 0) / 100);
  },

  "learning.hours.sum": async (context) => {
    const db = await getDb();
    const end = effectiveEnd(context);
    const [row] = await db
      .select({ minutes: sql<number>`coalesce(sum(${learningSessions.minutes}), 0)` })
      .from(learningSessions)
      .where(
        and(gte(learningSessions.date, context.period.start), lte(learningSessions.date, end)),
      );
    return Math.round((Number(row?.minutes ?? 0) / 60) * 10) / 10;
  },

  "body.weight.latest": async (context) => {
    const db = await getDb();
    const end = effectiveEnd(context);
    const [row] = await db
      .select({ weight: bodyMetrics.weight })
      .from(bodyMetrics)
      .where(and(lte(bodyMetrics.date, end), sql`${bodyMetrics.weight} is not null`))
      .orderBy(sql`${bodyMetrics.date} desc`)
      .limit(1);
    return row?.weight ?? null;
  },
};

const TRACKER_SOURCE_RE = /^tracker\.([^.]+)\.(sum|count)$/;

function trackerResolver(source: string): MetricResolver | null {
  const match = TRACKER_SOURCE_RE.exec(source);
  if (!match) return null;
  const trackerId = match[1];
  const mode = match[2];
  return async (context) => {
    const db = await getDb();
    const end = effectiveEnd(context);
    if (mode === "count") {
      const [row] = await db
        .select({ total: sql<number>`count(*)` })
        .from(trackerLogs)
        .where(
          and(
            eq(trackerLogs.trackerId, trackerId),
            gte(trackerLogs.date, context.period.start),
            lte(trackerLogs.date, end),
          ),
        );
      return Number(row?.total ?? 0);
    }
    const [row] = await db
      .select({ total: sql<number>`coalesce(sum(${trackerLogs.value}), 0)` })
      .from(trackerLogs)
      .where(
        and(
          eq(trackerLogs.trackerId, trackerId),
          gte(trackerLogs.date, context.period.start),
          lte(trackerLogs.date, end),
        ),
      );
    return Number(row?.total ?? 0);
  };
}

export function resolveMetricResolver(source: string): MetricResolver | null {
  return metricResolvers[source] ?? trackerResolver(source);
}

export async function resolveMetric(
  source: string,
  context: MetricContext,
): Promise<MetricResolution> {
  const db = await getDb();
  const resolver = resolveMetricResolver(source);
  if (!resolver) return { value: null, missing: true };
  const trackerMatch = TRACKER_SOURCE_RE.exec(source);
  if (trackerMatch) {
    const [tracker] = await db
      .select({ id: trackers.id })
      .from(trackers)
      .where(eq(trackers.id, trackerMatch[1]))
      .limit(1);
    if (!tracker) return { value: null, missing: true };
  }
  return { value: await resolver(context), missing: false };
}

export async function resolveMetricValue(
  source: string,
  context: MetricContext,
): Promise<number | null> {
  const result = await resolveMetric(source, context);
  return result.value;
}

export type MetricSourceOption = {
  value: string;
  label: string;
  /** Lower-case noun phrase used in plain-language previews, e.g. "gym sessions". */
  preview: string;
  group: "auto" | "tracker";
  /** Suggested unit for the form, when the metric has an obvious one. */
  targetUnit?: string;
};

export const STATIC_METRIC_SOURCES: MetricSourceOption[] = [
  {
    value: "gym.sessions.count",
    label: "Gym sessions",
    preview: "gym sessions",
    group: "auto",
    targetUnit: "sessions",
  },
  {
    value: "gym.level",
    label: "Gym level",
    preview: "your gym level",
    group: "auto",
    targetUnit: "level",
  },
  { value: "finance.savings.total", label: "Savings", preview: "total savings", group: "auto" },
  { value: "finance.expense.month", label: "Expenses", preview: "expenses", group: "auto" },
  {
    value: "learning.hours.sum",
    label: "Study hours",
    preview: "study hours",
    group: "auto",
    targetUnit: "hours",
  },
  {
    value: "body.weight.latest",
    label: "Latest weight",
    preview: "latest weight",
    group: "auto",
    targetUnit: "kg",
  },
];

function lowerFirst(value: string): string {
  const trimmed = value.trim();
  return trimmed ? trimmed.charAt(0).toLowerCase() + trimmed.slice(1) : trimmed;
}

function trackerSourceLabel(
  mode: "sum" | "count",
  tracker: { name: string; unit?: string | null },
): string {
  if (mode === "count") return `${tracker.name} (days logged)`;
  const unit = tracker.unit?.trim();
  return unit ? `${tracker.name} (${unit})` : `${tracker.name} (total)`;
}

export function trackerMetricSources(
  trackerRows: Array<{ id: string; name: string; unit?: string | null }>,
): MetricSourceOption[] {
  return trackerRows.flatMap((tracker) => [
    {
      value: `tracker.${tracker.id}.sum`,
      label: trackerSourceLabel("sum", tracker),
      preview: lowerFirst(tracker.name),
      group: "tracker" as const,
      targetUnit: tracker.unit?.trim() || undefined,
    },
    {
      value: `tracker.${tracker.id}.count`,
      label: trackerSourceLabel("count", tracker),
      preview: `${lowerFirst(tracker.name)} days logged`,
      group: "tracker" as const,
      targetUnit: "days",
    },
  ]);
}

export function metricSourceLabel(
  source: string | null | undefined,
  trackerRows: Array<{ id: string; name: string; unit?: string | null }> = [],
): string | null {
  if (!source) return null;
  const known = STATIC_METRIC_SOURCES.find((option) => option.value === source);
  if (known) return known.label;
  const match = TRACKER_SOURCE_RE.exec(source);
  if (match) {
    const tracker = trackerRows.find((row) => row.id === match[1]);
    if (tracker) return trackerSourceLabel(match[2] as "sum" | "count", tracker);
    return match[2] === "count" ? "Tracker days" : "Tracker total";
  }
  return source;
}

export type GoalProgressSource = "manual" | "rollup" | "metric";

export type GoalProgress = {
  pct: number;
  value: number | null;
  target: number | null;
  source: GoalProgressSource;
  childCount: number;
  taskCount: number;
  doneTaskCount: number;
  /** True when the bound metric source was deleted or is unknown. */
  sourceMissing: boolean;
};

export type PlanningSnapshot = {
  goals: Goal[];
  tasks: Task[];
  areas: Area[];
  progress: Map<string, GoalProgress>;
};

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function taskProgressAt(task: Task, asOf?: ISODate): number | null {
  if (!asOf) return task.status === "done" ? 100 : 0;
  const created = formatInTimeZone(task.createdAt);
  if (created > asOf) return null;
  if (task.status !== "done" || !task.doneAt) return 0;
  return formatInTimeZone(new Date(task.doneAt)) <= asOf ? 100 : 0;
}

export async function computeProgressMap(
  goalRows: Goal[],
  taskRows: Task[],
  options: { asOf?: ISODate } = {},
): Promise<Map<string, GoalProgress>> {
  const childrenByParent = new Map<string, Goal[]>();
  for (const goal of goalRows) {
    if (!goal.parentId) continue;
    const list = childrenByParent.get(goal.parentId) ?? [];
    list.push(goal);
    childrenByParent.set(goal.parentId, list);
  }

  const tasksByGoal = new Map<string, Task[]>();
  for (const task of taskRows) {
    if (!task.goalId) continue;
    const list = tasksByGoal.get(task.goalId) ?? [];
    list.push(task);
    tasksByGoal.set(task.goalId, list);
  }

  const progress = new Map<string, GoalProgress>();
  const visiting = new Set<string>();

  async function compute(goal: Goal): Promise<GoalProgress> {
    const cached = progress.get(goal.id);
    if (cached) return cached;

    const children = childrenByParent.get(goal.id) ?? [];
    const linked = tasksByGoal.get(goal.id) ?? [];
    const doneTaskCount = linked.filter((task) => task.status === "done").length;

    if (visiting.has(goal.id)) {
      return {
        pct: clampPct(goal.manualProgress),
        value: null,
        target: null,
        source: "manual",
        childCount: children.length,
        taskCount: linked.length,
        doneTaskCount,
        sourceMissing: false,
      };
    }
    visiting.add(goal.id);

    let result: GoalProgress;
    if (goal.metricSource) {
      const resolved = await resolveMetric(goal.metricSource, {
        goal,
        period: { start: goal.periodStart, end: goal.periodEnd },
        asOf: options.asOf,
      });
      const target = goal.targetValue;
      const value = resolved.missing ? null : resolved.value;
      const pct = target && target > 0 ? clampPct((Math.max(0, value ?? 0) / target) * 100) : 0;
      result = {
        pct,
        value,
        target,
        source: "metric",
        childCount: children.length,
        taskCount: linked.length,
        doneTaskCount,
        sourceMissing: resolved.missing,
      };
    } else {
      const units: number[] = [];
      for (const child of children) {
        units.push((await compute(child)).pct);
      }
      for (const task of linked) {
        const weight = taskProgressAt(task, options.asOf);
        if (weight !== null) units.push(weight);
      }
      const pct =
        units.length > 0
          ? clampPct(units.reduce((total, unit) => total + unit, 0) / units.length)
          : clampPct(goal.manualProgress);
      result = {
        pct,
        value: null,
        target: null,
        source: units.length > 0 ? "rollup" : "manual",
        childCount: children.length,
        taskCount: linked.length,
        doneTaskCount,
        sourceMissing: false,
      };
    }

    visiting.delete(goal.id);
    progress.set(goal.id, result);
    return result;
  }

  for (const goal of goalRows) {
    await compute(goal);
  }
  return progress;
}

export async function getPlanningSnapshot(
  options: { asOf?: ISODate } = {},
): Promise<PlanningSnapshot> {
  const db = await getDb();
  const [goalRows, taskRows, areaRows] = await Promise.all([
    db
      .select()
      .from(goals)
      .orderBy(asc(goals.sortOrder), asc(goals.periodStart), asc(goals.createdAt)),
    db.select().from(tasks).orderBy(asc(tasks.sortOrder), asc(tasks.createdAt)),
    db.select().from(areas).orderBy(asc(areas.sortOrder), asc(areas.name)),
  ]);
  const progress = await computeProgressMap(goalRows, taskRows, options);
  return { goals: goalRows, tasks: taskRows, areas: areaRows, progress };
}

export function defaultPeriodForLevel(level: GoalLevel, anchor: ISODate = todayISO()): Period {
  switch (level) {
    case "year":
      return yearPeriod(yearOf(anchor));
    case "quarter":
      return quarterPeriod(yearOf(anchor), quarterOf(anchor) as 1 | 2 | 3 | 4);
    case "month":
      return monthPeriod(yearOf(anchor), Number(anchor.slice(5, 7)));
    case "week":
      return weekPeriod(anchor);
  }
}

export type GoalInput = {
  title: string;
  description?: string | null;
  areaId?: string | null;
  level: GoalLevel;
  parentId?: string | null;
  periodStart: ISODate;
  periodEnd: ISODate;
  status?: GoalStatus;
  targetValue?: number | null;
  unit?: string | null;
  metricSource?: string | null;
  manualProgress?: number;
};

function normalizeInput(input: GoalInput) {
  return {
    title: input.title.trim(),
    description: input.description?.trim() || null,
    areaId: input.areaId || null,
    level: input.level,
    parentId: input.parentId || null,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    status: input.status ?? "active",
    targetValue: input.targetValue ?? null,
    unit: input.unit?.trim() || null,
    metricSource: input.metricSource?.trim() || null,
    manualProgress: Math.max(0, Math.min(100, Math.round(input.manualProgress ?? 0))),
  };
}

export async function createGoal(input: GoalInput): Promise<Goal> {
  const db = await getDb();
  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${goals.sortOrder}), 0)` })
    .from(goals);
  const [row] = await db
    .insert(goals)
    .values({ ...normalizeInput(input), sortOrder: Number(maxRow?.max ?? 0) + 1 })
    .returning();
  if (row.status === "completed") {
    await award({ module: "goals", sourceId: row.id, reason: "goal.completed" });
  }
  return row;
}

export async function updateGoal(id: string, input: GoalInput): Promise<Goal | null> {
  const db = await getDb();
  const [existing] = await db.select().from(goals).where(eq(goals.id, id)).limit(1);
  if (!existing) return null;
  const [row] = await db
    .update(goals)
    .set({ ...normalizeInput(input), updatedAt: new Date() })
    .where(eq(goals.id, id))
    .returning();
  if (row && existing.status !== "completed" && row.status === "completed") {
    await award({ module: "goals", sourceId: row.id, reason: "goal.completed" });
  }
  return row ?? null;
}

export async function setGoalStatus(id: string, status: GoalStatus): Promise<void> {
  const db = await getDb();
  const [existing] = await db.select().from(goals).where(eq(goals.id, id)).limit(1);
  if (!existing) return;
  await db.update(goals).set({ status, updatedAt: new Date() }).where(eq(goals.id, id));
  if (existing.status !== "completed" && status === "completed") {
    await award({ module: "goals", sourceId: id, reason: "goal.completed" });
  }
}

export async function setGoalManualProgress(id: string, manualProgress: number): Promise<void> {
  const db = await getDb();
  await db
    .update(goals)
    .set({
      manualProgress: Math.max(0, Math.min(100, Math.round(manualProgress))),
      updatedAt: new Date(),
    })
    .where(eq(goals.id, id));
}

export async function deleteGoal(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(goals).where(eq(goals.id, id));
}

export function descendantGoalIds(rootId: string, goalRows: Goal[]): Set<string> {
  const ids = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const goal of goalRows) {
      if (goal.parentId && ids.has(goal.parentId) && !ids.has(goal.id)) {
        ids.add(goal.id);
        changed = true;
      }
    }
  }
  return ids;
}

export function goalAncestors(goal: Goal, goalRows: Goal[]): Goal[] {
  const byId = new Map(goalRows.map((row) => [row.id, row]));
  const chain: Goal[] = [];
  let current = goal.parentId ? byId.get(goal.parentId) : undefined;
  const guard = new Set<string>();
  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    chain.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return chain;
}

export type ProgressPoint = { date: ISODate; pct: number };

export async function getGoalProgressHistory(
  goal: Goal,
  snapshot: PlanningSnapshot,
): Promise<ProgressPoint[]> {
  const today = todayISO();
  const last = goal.periodEnd < today ? goal.periodEnd : today;
  if (last < goal.periodStart) return [];

  const span = diffDays(last, goal.periodStart);
  const step = span <= 10 ? 1 : span <= 45 ? 7 : span <= 140 ? 14 : 30;
  const dates: ISODate[] = [];
  for (let date = goal.periodStart; date <= last; date = addDays(date, step)) {
    dates.push(date);
  }
  if (dates[dates.length - 1] !== last) dates.push(last);

  const points: ProgressPoint[] = [];
  for (const date of dates) {
    const progress = await computeProgressMap(snapshot.goals, snapshot.tasks, { asOf: date });
    points.push({ date, pct: progress.get(goal.id)?.pct ?? 0 });
  }
  return points;
}

export type YearVision = {
  year: number;
  theme: string;
  statement: string;
  byArea: Map<string, string>;
};

export async function getYearVision(year: number): Promise<YearVision> {
  const db = await getDb();
  const rows = await db.select().from(vision).where(eq(vision.year, year));
  const overall = rows.find((row) => !row.areaId);
  const byArea = new Map<string, string>();
  for (const row of rows) {
    if (row.areaId && row.statement) byArea.set(row.areaId, row.statement);
  }
  return {
    year,
    theme: overall?.theme ?? "",
    statement: overall?.statement ?? "",
    byArea,
  };
}

async function upsertVisionRow(
  year: number,
  areaId: string | null,
  values: { theme?: string | null; statement?: string | null },
): Promise<void> {
  const db = await getDb();
  const [existing] = await db
    .select()
    .from(vision)
    .where(
      and(
        eq(vision.year, year),
        areaId ? eq(vision.areaId, areaId) : sql`${vision.areaId} is null`,
      ),
    )
    .limit(1);
  if (existing) {
    await db
      .update(vision)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(vision.id, existing.id));
    return;
  }
  await db.insert(vision).values({ year, areaId, ...values });
}

export async function saveYearVision(
  year: number,
  theme: string,
  statement: string,
): Promise<void> {
  await upsertVisionRow(year, null, {
    theme: theme.trim() || null,
    statement: statement.trim() || null,
  });
}

export async function saveAreaVision(
  year: number,
  areaId: string,
  statement: string,
): Promise<void> {
  await upsertVisionRow(year, areaId, { statement: statement.trim() || null });
}
