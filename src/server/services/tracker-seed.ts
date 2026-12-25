import { and, count, eq, gt, inArray, notInArray, or } from "drizzle-orm";
import { SEEDED_TRACKER_NAMES, USER_TRACKER_CREATED_KEY } from "@/lib/onboarding-catalog";
import type { AppDatabase } from "@/server/db/client";
import { settings, trackers } from "@/server/db/schema";

const SEEDED_AT_KEY = "system.seeded_at";
const SEEDED_TRACKERS = [...SEEDED_TRACKER_NAMES];

/**
 * Counts trackers that belong to the user. Old databases were seeded by
 * `seedDefaults` with three default trackers, which do not count; new accounts
 * are never seeded with trackers, so any tracker created by the wizard or the
 * user counts even when it has one of the old default names.
 */
export async function countUserTrackers(db: AppDatabase): Promise<number> {
  const [[createdRow], [seededRow]] = await Promise.all([
    db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, USER_TRACKER_CREATED_KEY))
      .limit(1),
    db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, SEEDED_AT_KEY))
      .limit(1),
  ]);
  if (createdRow?.value === "1") {
    const [row] = await db.select({ value: count() }).from(trackers);
    return Number(row?.value ?? 0);
  }
  const seededAtMs = Date.parse(seededRow?.value ?? "");
  const where = Number.isFinite(seededAtMs)
    ? or(
        notInArray(trackers.name, SEEDED_TRACKERS),
        and(inArray(trackers.name, SEEDED_TRACKERS), gt(trackers.createdAt, new Date(seededAtMs))),
      )
    : notInArray(trackers.name, SEEDED_TRACKERS);
  const [row] = await db.select({ value: count() }).from(trackers).where(where);
  return Number(row?.value ?? 0);
}

export async function hasUserTrackers(db: AppDatabase): Promise<boolean> {
  return (await countUserTrackers(db)) > 0;
}

export async function markUserTrackerCreated(db: AppDatabase): Promise<void> {
  await db
    .insert(settings)
    .values({ key: USER_TRACKER_CREATED_KEY, value: "1" })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: "1", updatedAt: new Date() },
    });
}
