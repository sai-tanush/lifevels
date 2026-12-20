import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { xpEvents } from "@/server/db/schema";

export type XpModule =
  | "gym"
  | "tasks"
  | "goals"
  | "hobbies"
  | "body"
  | "learning"
  | "finance"
  | "daily"
  | "reviews";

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
 * Shared XP entry point used by every module.
 * Stub contract owned by the gamification worker: keep this signature stable.
 */
export async function award(input: AwardInput): Promise<{ xp: number; created: boolean }> {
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

  const xp = input.xp ?? 10;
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
