import { count, eq, notInArray } from "drizzle-orm";
import { getCurrentUserId, getDb } from "@/server/db/context";
import { findUserById } from "@/server/system/users";
import {
  finAccounts,
  goals,
  settings,
  tasks,
  trackers,
  transactions,
} from "@/server/db/schema";
import { ONBOARDING_KEYS, SEEDED_TRACKER_NAMES } from "@/lib/onboarding-catalog";

export * from "@/lib/onboarding-catalog";

const SEEDED_TRACKERS = [...SEEDED_TRACKER_NAMES];

async function hasAnyUserData(): Promise<boolean> {
  const db = await getDb();
  const [[goalCount], [taskCount], [txCount], [accountCount], [trackerCount]] =
    await Promise.all([
      db.select({ value: count() }).from(goals),
      db.select({ value: count() }).from(tasks),
      db.select({ value: count() }).from(transactions),
      db.select({ value: count() }).from(finAccounts),
      db
        .select({ value: count() })
        .from(trackers)
        .where(notInArray(trackers.name, SEEDED_TRACKERS)),
    ]);
  return (
    Number(goalCount?.value ?? 0) > 0 ||
    Number(taskCount?.value ?? 0) > 0 ||
    Number(txCount?.value ?? 0) > 0 ||
    Number(accountCount?.value ?? 0) > 0 ||
    Number(trackerCount?.value ?? 0) > 0
  );
}

/** True when the database has only seeded defaults (safe to offer sample data). */
export async function isDatabaseEmpty(): Promise<boolean> {
  return !(await hasAnyUserData());
}

/**
 * Whether a signed-in user should be sent to /welcome: onboarding is still
 * open and the database has no goals, tasks, transactions, accounts or
 * non-seeded trackers. Existing planners (including the owner) never see it.
 */
export async function shouldShowWelcome(): Promise<boolean> {
  const userId = await getCurrentUserId();
  if (userId) {
    const user = findUserById(userId);
    if (user?.role === "owner") return false;
  }
  const db = await getDb();
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, ONBOARDING_KEYS.status))
    .limit(1);
  const status = row?.value;
  if (status === "completed" || status === "skipped") return false;
  return !(await hasAnyUserData());
}
