import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { xpEvents } from "@/server/db/schema";
import { getGymStreakSync } from "./streakData";

export type XpModule =
  | "gym"
  | "tasks"
  | "goals"
  | "hobbies"
  | "body"
  | "learning"
  | "finance"
  | "daily"
  | "reviews"
  | "onboarding";

export type GymStat = "STR" | "AGI" | "VIT" | "END";

export type AwardInput = {
  module: XpModule;
  /** Id of the row that earned the XP; with `reason` it makes the award idempotent. */
  sourceId: string;
  /** Rule key, e.g. "task.done", "tracker.log", "workout.finish". */
  reason: string;
  /** Explicit XP; when omitted the rules table decides. */
  xp?: number;
  stat?: GymStat;
};

/**
 * XP rules table (PLAN.md §5). Callers pass `xp` when the award depends on
 * details the shared engine cannot see (workout minutes, volume, session
 * minutes), otherwise the rule value is used.
 */
export const XP_RULES: Record<string, number> = {
  "workout.finish": 50,
  "pr.new": 100,
  "quest.daily": 150,
  "dungeon.clear": 500,
  "task.done": 10,
  "task.done.p1": 25,
  "tracker.log": 10,
  "learning.session": 0,
  "transaction.log": 2,
  "budget.month_kept": 200,
  "focus.day_under_limit": 15,
  "onboarding.step": 25,
  "onboarding.complete": 100,
};

export const DEFAULT_XP = 10;
export const STREAK_XP_MULTIPLIER = 1.2;
export const STREAK_MULTIPLIER_DAYS = 7;

const STREAK_REASONS = new Set(["workout.finish", "pr.new", "quest.daily", "dungeon.clear"]);

/** Learning awards 1 XP per 3 focused minutes. */
export function xpForLearningMinutes(minutes: number): number {
  return Math.max(0, Math.floor(Math.max(0, minutes) / 3));
}

/** Workout XP: base 50 + 1 per minute + volume bonus (5 XP per 1,000 kg, capped). */
export function xpForWorkout(durationMin: number, volumeKg: number): number {
  const minutes = Math.max(0, Math.round(durationMin));
  const volumeBonus = Math.min(150, Math.max(0, Math.round(volumeKg / 1000) * 5));
  return XP_RULES["workout.finish"] + minutes + volumeBonus;
}

/**
 * Shared XP entry point used by every module.
 * Idempotent per (module, sourceId, reason); the 7-day gym streak multiplies
 * positive gym awards by 1.2.
 */
export async function award(input: AwardInput): Promise<{ xp: number; created: boolean }> {
  const db = await getDb();
  let xp = input.xp ?? XP_RULES[input.reason] ?? DEFAULT_XP;
  if (input.module === "gym" && xp > 0 && STREAK_REASONS.has(input.reason)) {
    const streak = await getGymStreakSync();
    if (streak.current >= STREAK_MULTIPLIER_DAYS) {
      xp = Math.round(xp * STREAK_XP_MULTIPLIER);
    }
  }

  const existing = db
    .select({ id: xpEvents.id, xp: xpEvents.xp })
    .from(xpEvents)
    .where(
      and(
        eq(xpEvents.module, input.module),
        eq(xpEvents.sourceId, input.sourceId),
        eq(xpEvents.reason, input.reason),
      ),
    )
    .get();
  if (existing) return { xp: existing.xp, created: false };

  db.insert(xpEvents)
    .values({
      module: input.module,
      sourceId: input.sourceId,
      reason: input.reason,
      xp,
      stat: input.stat ?? null,
    })
    .run();
  return { xp, created: true };
}
