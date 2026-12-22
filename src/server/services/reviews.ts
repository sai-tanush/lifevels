import { and, desc, eq, gte, lt, lte, sql } from "drizzle-orm";
import {
  addDays,
  formatDate,
  formatMonth,
  isoWeekNumber,
  monthPeriod,
  quarterOf,
  quarterPeriod,
  startOfDayTimestamp,
  weekPeriod,
  yearOf,
  yearPeriod,
  type ISODate,
  type Period,
} from "@/lib/dates";
import { getDb } from "@/server/db/context";
import {
  reviews,
  tasks,
  trackerLogs,
  wins,
  xpEvents,
  type Review,
  type ReviewAnswers,
} from "@/server/db/schema";
import { computeProgressMap, getPlanningSnapshot } from "./goals";
import { isScreenTimeTracker, isTargetMet, listTrackersWithArea } from "./trackers";

export const REVIEW_TYPES = ["week", "month", "quarter", "year"] as const;
export type ReviewType = (typeof REVIEW_TYPES)[number];

export function isReviewType(value: string): value is ReviewType {
  return (REVIEW_TYPES as readonly string[]).includes(value);
}

export type ReviewPrompt = { key: string; label: string; placeholder: string };

export const REVIEW_TEMPLATES: Record<
  ReviewType,
  { label: string; description: string; prompts: ReviewPrompt[] }
> = {
  week: {
    label: "Weekly review",
    description: "Close the week in ten minutes: what worked, what slipped, what is next.",
    prompts: [
      { key: "wins", label: "Wins", placeholder: "What went well this week?" },
      { key: "misses", label: "Misses", placeholder: "What slipped, and why?" },
      { key: "lessons", label: "Lessons", placeholder: "What did you learn?" },
      {
        key: "nextFocus",
        label: "Next week's focus",
        placeholder: "The one thing that matters most next week.",
      },
    ],
  },
  month: {
    label: "Monthly review",
    description: "Zoom out on the month and adjust the next one.",
    prompts: [
      { key: "highlights", label: "Highlights", placeholder: "Moments worth remembering." },
      { key: "challenges", label: "Challenges", placeholder: "What was hard this month?" },
      { key: "lessons", label: "Lessons", placeholder: "What did the month teach you?" },
      {
        key: "nextFocus",
        label: "Next month's focus",
        placeholder: "What should the next month be about?",
      },
    ],
  },
  quarter: {
    label: "Quarterly review",
    description: "Check the direction of the quarter and set the next one.",
    prompts: [
      { key: "biggestWins", label: "Biggest wins", placeholder: "What moved forward?" },
      { key: "stalled", label: "What stalled", placeholder: "What did not move, and why?" },
      { key: "lessons", label: "Lessons", placeholder: "What would you do differently?" },
      {
        key: "nextQuarter",
        label: "Next quarter's focus",
        placeholder: "Two or three things to aim at.",
      },
    ],
  },
  year: {
    label: "Yearly review",
    description: "Close the year honestly before planning the next one.",
    prompts: [
      { key: "proudest", label: "Proudest moments", placeholder: "What are you proud of?" },
      { key: "unfinished", label: "What stayed unfinished", placeholder: "What slipped away?" },
      { key: "lessons", label: "Lessons", placeholder: "What did the year teach you?" },
      {
        key: "nextYear",
        label: "Theme for next year",
        placeholder: "One line to carry into the next year.",
      },
    ],
  },
};

export function reviewPeriod(type: ReviewType, anchor: ISODate): Period {
  switch (type) {
    case "week":
      return weekPeriod(anchor);
    case "month":
      return monthPeriod(yearOf(anchor), Number(anchor.slice(5, 7)));
    case "quarter":
      return quarterPeriod(yearOf(anchor), quarterOf(anchor) as 1 | 2 | 3 | 4);
    case "year":
      return yearPeriod(yearOf(anchor));
  }
}

export function reviewLabel(type: ReviewType, period: Period): string {
  switch (type) {
    case "week":
      return `Week ${isoWeekNumber(period.start)} · ${formatDate(period.start)} – ${formatDate(period.end)}`;
    case "month":
      return formatMonth(period.start.slice(0, 7));
    case "quarter":
      return `Q${quarterOf(period.start)} ${yearOf(period.start)}`;
    case "year":
      return String(yearOf(period.start));
  }
}

export type ReviewStats = {
  tasksDone: number;
  tasksCreated: number;
  wins: number;
  goalsTracked: number;
  goalsCompleted: number;
  goalsAvgProgress: number;
  goalsProgressDelta: number;
  xpEarned: number;
  screenTime: { daysLogged: number; daysWithinLimit: number } | null;
};

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

export async function getReviewStats(period: Period): Promise<ReviewStats> {
  const db = await getDb();
  const start = new Date(startOfDayTimestamp(period.start));
  const end = new Date(startOfDayTimestamp(addDays(period.end, 1)));

  const [doneRows, createdRows, winRows, xpRows, snapshot] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)` })
      .from(tasks)
      .where(and(eq(tasks.status, "done"), gte(tasks.doneAt, start), lt(tasks.doneAt, end))),
    db
      .select({ total: sql<number>`count(*)` })
      .from(tasks)
      .where(and(gte(tasks.createdAt, start), lt(tasks.createdAt, end))),
    db
      .select({ total: sql<number>`count(*)` })
      .from(wins)
      .where(and(gte(wins.date, period.start), sql`${wins.date} <= ${period.end}`)),
    db
      .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
      .from(xpEvents)
      .where(and(gte(xpEvents.ts, start), lt(xpEvents.ts, end))),
    getPlanningSnapshot(),
  ]);

  const screenTimeTrackers = (await listTrackersWithArea()).filter(
    (tracker) => tracker.active && isScreenTimeTracker(tracker),
  );
  let screenTime: ReviewStats["screenTime"] = null;
  if (screenTimeTrackers.length > 0) {
    const ids = new Set(screenTimeTrackers.map((tracker) => tracker.id));
    const logs = await db
      .select({
        trackerId: trackerLogs.trackerId,
        date: trackerLogs.date,
        value: trackerLogs.value,
      })
      .from(trackerLogs)
      .where(and(gte(trackerLogs.date, period.start), lte(trackerLogs.date, period.end)));
    const byDate = new Map<string, Map<string, number>>();
    for (const log of logs) {
      if (!ids.has(log.trackerId)) continue;
      const forDay = byDate.get(log.date) ?? new Map<string, number>();
      forDay.set(log.trackerId, (forDay.get(log.trackerId) ?? 0) + log.value);
      byDate.set(log.date, forDay);
    }
    let daysLogged = 0;
    let daysWithinLimit = 0;
    for (const forDay of byDate.values()) {
      daysLogged += 1;
      let within = true;
      for (const tracker of screenTimeTrackers) {
        const total = forDay.get(tracker.id);
        if (total == null) continue;
        if (
          tracker.targetValue != null &&
          tracker.targetValue > 0 &&
          !isTargetMet(total, tracker.targetValue, "at_most")
        ) {
          within = false;
          break;
        }
      }
      if (within) daysWithinLimit += 1;
    }
    screenTime = { daysLogged, daysWithinLimit };
  }

  const relevantGoals = snapshot.goals.filter(
    (goal) => goal.periodStart <= period.end && goal.periodEnd >= period.start,
  );
  const currentPcts = relevantGoals.map((goal) => snapshot.progress.get(goal.id)?.pct ?? 0);
  const atStart = await computeProgressMap(snapshot.goals, snapshot.tasks, {
    asOf: period.start,
  });
  const startPcts = relevantGoals.map((goal) => atStart.get(goal.id)?.pct ?? 0);

  const goalsCompleted = relevantGoals.filter(
    (goal) =>
      goal.status === "completed" &&
      goal.updatedAt.getTime() >= start.getTime() &&
      goal.updatedAt.getTime() < end.getTime(),
  ).length;

  return {
    tasksDone: Number(doneRows[0]?.total ?? 0),
    tasksCreated: Number(createdRows[0]?.total ?? 0),
    wins: Number(winRows[0]?.total ?? 0),
    goalsTracked: relevantGoals.length,
    goalsCompleted,
    goalsAvgProgress: average(currentPcts),
    goalsProgressDelta: average(currentPcts) - average(startPcts),
    xpEarned: Number(xpRows[0]?.total ?? 0),
    screenTime,
  };
}

export async function getReview(type: ReviewType, periodStart: ISODate): Promise<Review | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(reviews)
    .where(and(eq(reviews.type, type), eq(reviews.periodStart, periodStart)))
    .limit(1);
  return row ?? null;
}

export async function saveReview(
  type: ReviewType,
  period: Period,
  answers: ReviewAnswers,
): Promise<Review> {
  const db = await getDb();
  const [row] = await db
    .insert(reviews)
    .values({
      type,
      periodStart: period.start,
      periodEnd: period.end,
      answers,
    })
    .onConflictDoUpdate({
      target: [reviews.type, reviews.periodStart],
      set: { periodEnd: period.end, answers, updatedAt: new Date() },
    })
    .returning();
  return row;
}

export async function deleteReview(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(reviews).where(eq(reviews.id, id));
}

export async function getReviewHistory(): Promise<Review[]> {
  const db = await getDb();
  return db.select().from(reviews).orderBy(desc(reviews.periodStart), desc(reviews.createdAt));
}
