import { count, eq, notInArray } from "drizzle-orm";
import { DEFAULT_TIMEZONE } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import type { AppDatabase } from "@/server/db/client";
import {
  alertInbox,
  areas,
  bodyMetrics,
  budgets,
  categorizeRules,
  dailyEntries,
  externalActivities,
  finAccounts,
  finPockets,
  finTransfers,
  goals,
  integrations,
  invHoldings,
  invValuations,
  learningFields,
  learningItems,
  learningNotes,
  learningSessions,
  personalRecords,
  recurringTransactions,
  reviews,
  savingsEntries,
  savingsGoals,
  settings,
  tasks,
  trackerLogs,
  transactions,
  vision,
  wins,
  workouts,
} from "@/server/db/schema";
import {
  ONBOARDING_KEYS,
  SEEDED_AREA_NAMES,
  USER_TRACKER_CREATED_KEY,
} from "@/lib/onboarding-catalog";
import { countUserTrackers } from "@/server/services/tracker-seed";

export * from "@/lib/onboarding-catalog";

const IGNORED_SETTING_PREFIXES = ["onboarding.", "tour.", "whatsnew.", "system."];
const IGNORED_SETTING_KEYS = new Set<string>([USER_TRACKER_CREATED_KEY]);
const DEFAULT_SETTING_VALUES: Record<string, string> = {
  timezone: DEFAULT_TIMEZONE,
  week_start: "1",
  currency: "INR",
  [ONBOARDING_KEYS.hunterEnabled]: "true",
  profile_name: "Hunter",
};

async function hasChangedSettings(db: AppDatabase): Promise<boolean> {
  const rows = await db.select({ key: settings.key, value: settings.value }).from(settings);
  return rows.some(({ key, value }) => {
    if (IGNORED_SETTING_KEYS.has(key)) return false;
    if (IGNORED_SETTING_PREFIXES.some((prefix) => key.startsWith(prefix))) return false;
    if (key in DEFAULT_SETTING_VALUES) return value !== DEFAULT_SETTING_VALUES[key];
    return true;
  });
}

async function hasAnyUserData(db: AppDatabase): Promise<boolean> {
  const [counts, userTrackers, settingsChanged] = await Promise.all([
    Promise.all([
      db.select({ value: count() }).from(goals),
      db.select({ value: count() }).from(tasks),
      db.select({ value: count() }).from(transactions),
      db.select({ value: count() }).from(budgets),
      db.select({ value: count() }).from(finAccounts),
      db.select({ value: count() }).from(finPockets),
      db.select({ value: count() }).from(finTransfers),
      db.select({ value: count() }).from(recurringTransactions),
      db.select({ value: count() }).from(invHoldings),
      db.select({ value: count() }).from(invValuations),
      db.select({ value: count() }).from(savingsGoals),
      db.select({ value: count() }).from(savingsEntries),
      db.select({ value: count() }).from(dailyEntries),
      db.select({ value: count() }).from(wins),
      db.select({ value: count() }).from(reviews),
      db.select({ value: count() }).from(trackerLogs),
      db.select({ value: count() }).from(bodyMetrics),
      db.select({ value: count() }).from(learningFields),
      db.select({ value: count() }).from(learningItems),
      db.select({ value: count() }).from(learningSessions),
      db.select({ value: count() }).from(learningNotes),
      db.select({ value: count() }).from(workouts),
      db.select({ value: count() }).from(categorizeRules),
      db.select({ value: count() }).from(integrations),
      db.select({ value: count() }).from(alertInbox),
      db.select({ value: count() }).from(externalActivities),
      db.select({ value: count() }).from(personalRecords),
      db.select({ value: count() }).from(vision),
      db
        .select({ value: count() })
        .from(areas)
        .where(notInArray(areas.name, [...SEEDED_AREA_NAMES])),
    ]),
    countUserTrackers(db),
    hasChangedSettings(db),
  ]);
  if (userTrackers > 0 || settingsChanged) return true;
  return counts.some((rows) => Number(rows[0]?.value ?? 0) > 0);
}

/** True when the database has only seeded defaults (safe to offer sample data). */
export async function isDatabaseEmpty(): Promise<boolean> {
  const db = await getDb();
  return !(await hasAnyUserData(db));
}

export type WelcomeDecisionInput = {
  /** `onboarding.status`, or null when unset. */
  onboardingStatus?: string | null;
  /** True when the planner has any user content. */
  hasUserData: boolean;
};

/**
 * Whether a signed-in user should be sent to /welcome: onboarding is open
 * (unset, pending or in progress) and the database has no user content.
 * Existing planners (owner or member) have content or a terminal status, so
 * they are never redirected. Unknown statuses stay out of the wizard.
 */
export function shouldShowWelcomeFor(input: WelcomeDecisionInput): boolean {
  const status = input.onboardingStatus ?? null;
  const onboardingOpen = status === null || status === "pending" || status === "in_progress";
  if (!onboardingOpen) return false;
  return !input.hasUserData;
}

export async function shouldShowWelcome(): Promise<boolean> {
  const db = await getDb();
  const [row, hasData] = await Promise.all([
    db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, ONBOARDING_KEYS.status))
      .limit(1),
    hasAnyUserData(db),
  ]);
  return shouldShowWelcomeFor({
    onboardingStatus: row[0]?.value ?? null,
    hasUserData: hasData,
  });
}
