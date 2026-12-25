import { count, eq, notInArray } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import type { AppDatabase } from "@/server/db/client";
import {
  areas,
  bodyMetrics,
  budgets,
  categorizeRules,
  dailyEntries,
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
  recurringTransactions,
  reviews,
  savingsEntries,
  savingsGoals,
  settings,
  tasks,
  trackerLogs,
  transactions,
  wins,
  workouts,
} from "@/server/db/schema";
import { ONBOARDING_KEYS, SEEDED_AREA_NAMES } from "@/lib/onboarding-catalog";
import { countUserTrackers } from "@/server/services/tracker-seed";

export * from "@/lib/onboarding-catalog";

async function hasAnyUserData(db: AppDatabase): Promise<boolean> {
  const [
    goalCount,
    taskCount,
    txCount,
    budgetCount,
    accountCount,
    pocketCount,
    transferCount,
    recurringCount,
    holdingCount,
    valuationCount,
    savingsGoalCount,
    savingsEntryCount,
    dailyEntryCount,
    winCount,
    reviewCount,
    trackerLogCount,
    bodyMetricCount,
    learningFieldCount,
    learningItemCount,
    learningSessionCount,
    learningNoteCount,
    workoutCount,
    categorizeRuleCount,
    integrationCount,
    customAreaCount,
    userTrackers,
  ] = await Promise.all([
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
    db
      .select({ value: count() })
      .from(areas)
      .where(notInArray(areas.name, [...SEEDED_AREA_NAMES])),
    countUserTrackers(db),
  ]);
  const counts = [
    goalCount,
    taskCount,
    txCount,
    budgetCount,
    accountCount,
    pocketCount,
    transferCount,
    recurringCount,
    holdingCount,
    valuationCount,
    savingsGoalCount,
    savingsEntryCount,
    dailyEntryCount,
    winCount,
    reviewCount,
    trackerLogCount,
    bodyMetricCount,
    learningFieldCount,
    learningItemCount,
    learningSessionCount,
    learningNoteCount,
    workoutCount,
    categorizeRuleCount,
    integrationCount,
    customAreaCount,
  ];
  return counts.some((rows) => Number(rows[0]?.value ?? 0) > 0) || userTrackers > 0;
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
 * Whether a signed-in user should be sent to /welcome: onboarding is still
 * open and the database has no user content. Existing planners (owner or
 * member) have content or a terminal status, so they are never redirected.
 */
export function shouldShowWelcomeFor(input: WelcomeDecisionInput): boolean {
  const status = input.onboardingStatus;
  if (status === "completed" || status === "skipped") return false;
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
