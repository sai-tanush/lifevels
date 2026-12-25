import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  exercises,
  GYM_STATS,
  workoutSets,
  xpEvents,
  type GymStat,
} from "@/server/db/schema";
import {
  emptyStatMap,
  getStatAllocations,
  setStatAllocations,
  type StatMap,
} from "./hunterSettings";
import { isPlausibleSet } from "@/lib/gym-limits";
import { levelProgress } from "./curve";

export const STAT_META: Record<GymStat, { label: string; code: string; blurb: string }> = {
  STR: { label: "Strength", code: "STR", blurb: "Heavy lifts and pushing power." },
  AGI: { label: "Agility", code: "AGI", blurb: "Speed, footwork and control." },
  VIT: { label: "Vitality", code: "VIT", blurb: "Mobility, recovery and resilience." },
  END: { label: "Endurance", code: "END", blurb: "Cardio, core and stamina." },
};

/**
 * Training load for one set, in "kg-equivalent" points. Weighted sets use
 * reps × kg, bodyweight reps count at 10 kg each, distance and time add a
 * small amount so cardio and mobility still feed their stat.
 */
export function setLoad(set: {
  reps?: number | null;
  weightKg?: number | null;
  distanceKm?: number | null;
  durationSec?: number | null;
}): number {
  if (!isPlausibleSet(set)) return 0;
  const reps = set.reps ?? 0;
  const weight = set.weightKg ?? 0;
  const base = weight > 0 ? reps * weight : reps * 10;
  return base + (set.distanceKm ?? 0) * 120 + (set.durationSec ?? 0) * 1.5;
}

/** Stat value gained from training: starts at 5 and grows with sqrt(load). */
export function derivedStatFromLoad(load: number): number {
  if (load <= 0) return 5;
  return 5 + Math.round(Math.sqrt(load / 8));
}

export type StatBreakdown = {
  derived: StatMap;
  allocated: StatMap;
  total: StatMap;
  load: StatMap;
};

export function combineStats(derived: StatMap, allocated: StatMap): StatMap {
  const total = emptyStatMap();
  for (const stat of GYM_STATS) total[stat] = derived[stat] + allocated[stat];
  return total;
}

export async function getStatBreakdown(): Promise<StatBreakdown> {
  const db = await getDb();
  const rows = await db
    .select({
      stat: exercises.stat,
      reps: workoutSets.reps,
      weightKg: workoutSets.weightKg,
      distanceKm: workoutSets.distanceKm,
      durationSec: workoutSets.durationSec,
    })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id));

  const load = emptyStatMap();
  for (const row of rows) {
    load[row.stat] += setLoad(row);
  }

  const derived = emptyStatMap();
  for (const stat of GYM_STATS) derived[stat] = derivedStatFromLoad(load[stat]);

  const allocated = await getStatAllocations();
  return { derived, allocated, total: combineStats(derived, allocated), load };
}

export async function getGymLevelNumber(): Promise<number> {
  const db = await getDb();
  const row = db
    .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
    .from(xpEvents)
    .where(eq(xpEvents.module, "gym"))
    .get();
  return levelProgress(Number(row?.total ?? 0)).level;
}

export function pointsForGymLevel(level: number): number {
  return Math.max(0, Math.floor(level));
}

export async function getStatPointBudget(): Promise<{
  earned: number;
  spent: number;
  available: number;
}> {
  const [level, allocated] = await Promise.all([getGymLevelNumber(), getStatAllocations()]);
  const earned = pointsForGymLevel(level);
  const spent = GYM_STATS.reduce((sum, stat) => sum + allocated[stat], 0);
  return { earned, spent, available: Math.max(0, earned - spent) };
}

export async function allocateStat(
  stat: GymStat,
): Promise<{ ok: boolean; error?: string; available: number; allocated: StatMap }> {
  const [level, allocated] = await Promise.all([getGymLevelNumber(), getStatAllocations()]);
  const earned = pointsForGymLevel(level);
  const spent = GYM_STATS.reduce((sum, s) => sum + allocated[s], 0);
  if (earned - spent <= 0) {
    return { ok: false, error: "No stat points available.", available: 0, allocated };
  }
  const next = { ...allocated, [stat]: allocated[stat] + 1 };
  await setStatAllocations(next);
  return { ok: true, available: earned - spent - 1, allocated: next };
}
