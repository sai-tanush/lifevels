import { count, notInArray } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  finAccounts,
  goals,
  tasks,
  trackers,
  transactions,
} from "@/server/db/schema";
import { getSetting } from "@/server/settings";

export const ONBOARDING_KEYS = {
  status: "onboarding.status",
  step: "onboarding.step",
  tourSeenPrefix: "tour.",
  tourSeenSuffix: ".seen",
  whatsNewSeenVersion: "whatsnew.seen_version",
  hunterEnabled: "hunter.enabled",
  sampleData: "onboarding.sample_data",
} as const;

export const TOUR_IDS = ["dashboard", "daily", "goals", "finance", "gym"] as const;

const SEEDED_TRACKER_NAMES = ["Badminton", "Reading", "Meditation"] as const;

/**
 * New accounts (empty planner, no explicit terminal status) see the welcome
 * wizard. Existing planners never do, even while their status is unset.
 */
export async function shouldShowWelcome(): Promise<boolean> {
  const status = await getSetting(ONBOARDING_KEYS.status);
  if (status === "completed" || status === "skipped") return false;

  const db = await getDb();
  const [goalCount, taskCount, transactionCount, accountCount, trackerCount] = await Promise.all([
    db.select({ value: count() }).from(goals),
    db.select({ value: count() }).from(tasks),
    db.select({ value: count() }).from(transactions),
    db.select({ value: count() }).from(finAccounts),
    db
      .select({ value: count() })
      .from(trackers)
      .where(notInArray(trackers.name, [...SEEDED_TRACKER_NAMES])),
  ]);

  return [goalCount, taskCount, transactionCount, accountCount, trackerCount].every(
    (rows) => Number(rows[0]?.value ?? 0) === 0,
  );
}
