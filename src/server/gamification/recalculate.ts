import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  personalRecords,
  workoutSets,
  workouts,
  xpEvents,
} from "@/server/db/schema";
import { checkAchievements } from "./achievements";
import { getTotalXp } from "./player";

function estimateOneRm(weightKg: number, reps: number): number {
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

/**
 * Rebuild derived gym data from the event log: sync workout XP totals, recompute
 * personal records from all logged sets and re-check achievements. Levels and
 * stats are always derived from xp_events / sets, so nothing else is stored.
 */
export async function recalculateAll(): Promise<{
  workouts: number;
  xpEvents: number;
  prs: number;
  achievements: number;
  gymXp: number;
}> {
  const db = await getDb();
  const workoutRows = await db.select({ id: workouts.id }).from(workouts);
  const xpRows = await db
    .select({ sourceId: xpEvents.sourceId, xp: xpEvents.xp })
    .from(xpEvents)
    .where(and(eq(xpEvents.module, "gym"), eq(xpEvents.reason, "workout.finish")));
  const xpByWorkout = new Map<string, number>();
  for (const row of xpRows) {
    if (!row.sourceId) continue;
    xpByWorkout.set(row.sourceId, (xpByWorkout.get(row.sourceId) ?? 0) + row.xp);
  }
  for (const workout of workoutRows) {
    await db
      .update(workouts)
      .set({ xpAwarded: xpByWorkout.get(workout.id) ?? 0, updatedAt: new Date() })
      .where(eq(workouts.id, workout.id));
  }

  const setRows = await db
    .select({
      exerciseId: workoutSets.exerciseId,
      reps: workoutSets.reps,
      weightKg: workoutSets.weightKg,
      date: workouts.date,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id));

  type Best = { value: number; date: string };
  const bests = new Map<string, Best>();
  function consider(exerciseId: string, metric: string, value: number, date: string) {
    if (!Number.isFinite(value) || value <= 0) return;
    const key = `${exerciseId}:${metric}`;
    const current = bests.get(key);
    if (!current || value > current.value) bests.set(key, { value, date });
  }
  for (const row of setRows) {
    if (!row.exerciseId) continue;
    const reps = row.reps ?? 0;
    const weight = row.weightKg ?? 0;
    if (reps > 0) consider(row.exerciseId, "reps", reps, row.date);
    if (weight > 0) {
      consider(row.exerciseId, "weight", weight, row.date);
      if (reps > 0) consider(row.exerciseId, "one_rm", estimateOneRm(weight, reps), row.date);
    }
  }

  let prs = 0;
  for (const [key, best] of bests) {
    const [exerciseId, metric] = key.split(":");
    const existing = db
      .select()
      .from(personalRecords)
      .where(and(eq(personalRecords.exerciseId, exerciseId), eq(personalRecords.metric, metric)))
      .get();
    if (!existing) {
      await db.insert(personalRecords).values({
        exerciseId,
        metric,
        value: best.value,
        date: best.date,
      });
      prs += 1;
    } else if (best.value > existing.value) {
      await db
        .update(personalRecords)
        .set({ value: best.value, date: best.date, updatedAt: new Date() })
        .where(eq(personalRecords.id, existing.id));
      prs += 1;
    }
  }

  const newlyUnlocked = await checkAchievements();
  const gymXp = await getTotalXp("gym");

  return {
    workouts: workoutRows.length,
    xpEvents: xpRows.length,
    prs,
    achievements: newlyUnlocked.length,
    gymXp,
  };
}
