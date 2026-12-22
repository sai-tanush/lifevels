import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { settings, workouts } from "@/server/db/schema";
import { getDailyPageData } from "@/server/services/daily";
import { computeCheckinGaps, GYM_PLANNED_DAYS_KEY, type CheckinGap } from "@/lib/agent-checkin";

/** Monday-first weekday number (1 = Monday … 7 = Sunday) for a YYYY-MM-DD date. */
export function weekdayMondayFirst(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function parsePlannedGymDays(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const days = new Set<number>();
    for (const item of parsed) {
      const day = Number(item);
      if (Number.isInteger(day) && day >= 1 && day <= 7) days.add(day);
    }
    return [...days].sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export async function getPlannedGymDays(): Promise<number[]> {
  const db = await getDb();
  const row = db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, GYM_PLANNED_DAYS_KEY))
    .get();
  return parsePlannedGymDays(row?.value);
}

export async function setPlannedGymDays(days: readonly number[]): Promise<void> {
  const clean = [...new Set(days.map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort(
    (a, b) => a - b,
  );
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key: GYM_PLANNED_DAYS_KEY, value: JSON.stringify(clean) })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: JSON.stringify(clean), updatedAt: new Date() },
    });
}

export type CheckinSummary = {
  gaps: CheckinGap[];
  habitNamesNotLogged: string[];
  journalEmpty: boolean;
  workoutMissing: boolean;
  openTasksDue: string[];
};

/** Collects today's gaps using the same services the dashboard uses. */
export async function getTodayCheckinGaps(today: string): Promise<CheckinSummary> {
  const [day, plannedDays] = await Promise.all([getDailyPageData(today), getPlannedGymDays()]);
  const db = await getDb();
  const habitNamesNotLogged = day.habits
    .filter((entry) => !entry.log || entry.log.value <= 0)
    .map((entry) => entry.tracker.name);
  const journalEmpty = !(day.entry?.journal?.trim() ?? "");
  const openTasksDue = day.tasks
    .filter((task) => task.status !== "done" && task.status !== "cancelled")
    .map((task) => task.title);
  let workoutMissing = false;
  if (plannedDays.includes(weekdayMondayFirst(today))) {
    const rows = await db
      .select({ id: workouts.id })
      .from(workouts)
      .where(eq(workouts.date, today))
      .limit(1);
    workoutMissing = rows.length === 0;
  }
  const gaps = computeCheckinGaps({
    habitNamesNotLogged,
    journalEmpty,
    workoutMissing,
    openTasksDue,
  });
  return { gaps, habitNamesNotLogged, journalEmpty, workoutMissing, openTasksDue };
}
