import { and, eq, gt, gte, lt, sql } from "drizzle-orm";
import { addDays, startOfDayTimestamp, todayISO } from "@/lib/dates";
import { GYM_DAILY_XP_CAP, GYM_SESSION_XP_CAP } from "@/lib/gym-limits";
import { getDb } from "@/server/db/context";
import { xpEvents } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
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
  /** Start of the gym session this award belongs to; caps session XP at 400. */
  sessionStart?: Date;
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
 * positive gym awards by 1.2. Positive gym awards are capped at 1000 per day
 * (user timezone) and 400 per session, checked atomically with the insert.
 */
export async function award(input: AwardInput): Promise<{ xp: number; created: boolean }> {
  let xp = input.xp ?? XP_RULES[input.reason] ?? DEFAULT_XP;
  if (input.module === "gym" && xp > 0 && STREAK_REASONS.has(input.reason)) {
    const streak = await getGymStreakSync();
    if (streak.current >= STREAK_MULTIPLIER_DAYS) {
      xp = Math.round(xp * STREAK_XP_MULTIPLIER);
    }
  }

  const timezone = input.module === "gym" && xp > 0 ? (await getAppSettings()).timezone : null;
  const db = await getDb();
  return db.transaction(
    (tx) => {
      const existing = tx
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

      if (input.module === "gym" && xp > 0) {
        if (timezone) {
          const day = todayISO(timezone);
          const start = new Date(startOfDayTimestamp(day, timezone));
          const end = new Date(startOfDayTimestamp(addDays(day, 1), timezone));
          const todayRow = tx
            .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
            .from(xpEvents)
            .where(
              and(
                eq(xpEvents.module, "gym"),
                gt(xpEvents.xp, 0),
                gte(xpEvents.ts, start),
                lt(xpEvents.ts, end),
              ),
            )
            .get();
          const remainingToday = Math.max(0, GYM_DAILY_XP_CAP - Number(todayRow?.total ?? 0));
          xp = Math.min(xp, remainingToday);
        }
        if (xp > 0 && input.sessionStart) {
          const sessionRow = tx
            .select({
              total: sql<number>`coalesce(sum(case when ${xpEvents.xp} > 0 then ${xpEvents.xp} else 0 end), 0)`,
            })
            .from(xpEvents)
            .where(and(eq(xpEvents.module, "gym"), gte(xpEvents.ts, input.sessionStart)))
            .get();
          const remainingSession = Math.max(0, GYM_SESSION_XP_CAP - Number(sessionRow?.total ?? 0));
          xp = Math.min(xp, remainingSession);
        }
      }

      const latest = tx
        .select({ value: sql<number>`coalesce(max(${xpEvents.ts}), 0)` })
        .from(xpEvents)
        .get();
      const ts = new Date(Math.max(Date.now(), Number(latest?.value ?? 0) + 1));
      tx.insert(xpEvents)
        .values({
          ts,
          module: input.module,
          sourceId: input.sourceId,
          reason: input.reason,
          xp,
          stat: input.stat ?? null,
        })
        .run();
      return { xp, created: true };
    },
    { behavior: "immediate" },
  );
}
