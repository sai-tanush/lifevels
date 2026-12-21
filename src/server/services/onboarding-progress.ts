import { and, eq, gte, isNotNull, lte, ne, notInArray } from "drizzle-orm";
import { todayISO, yearPeriod } from "@/lib/dates";
import {
  CHECKLIST_BONUS_XP,
  CHECKLIST_STEP_XP,
  CHECKLIST_BONUS_SOURCE_ID,
  checklistProgress,
  checklistXpSourceId,
  computeOnboardingChecklist,
  SEEDED_TRACKER_NAMES,
  type OnboardingChecklistFacts,
  type OnboardingChecklistItem,
} from "@/lib/onboarding-checklist";
import { plannerYear } from "@/components/planning/goal-periods";
import { getDb } from "@/server/db/context";
import {
  budgets,
  finAccounts,
  goals,
  integrations,
  tasks,
  trackerLogs,
  trackers,
  transactions,
  workouts,
} from "@/server/db/schema";
import { award } from "@/server/gamification/award";
import { getSettingValue, HUNTER_NAME_KEY } from "@/server/gamification/hunterSettings";
import { getAppSettings, getSetting } from "@/server/settings";
import { ONBOARDING_KEYS } from "@/lib/onboarding";
import { getYearVision } from "@/server/services/goals";
import { GOOGLE_PROVIDER } from "@/server/integrations/google/config";

async function exists(query: Promise<Array<{ id: string }>>): Promise<boolean> {
  const rows = await query;
  return rows.length > 0;
}

/** Reads the real planner data behind each setup checklist item. */
export async function loadOnboardingChecklistFacts(): Promise<OnboardingChecklistFacts> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const year = plannerYear(todayISO(timezone));
  const { start: yearStart, end: yearEnd } = yearPeriod(year);

  const [
    vision,
    hunterName,
    hunterEnabledSetting,
    hasGoal,
    hasTracker,
    hasBudget,
    hasAccount,
    hasExpense,
    hasWorkout,
    hasTrackerLog,
    hasDoneTask,
    hasCalendar,
  ] = await Promise.all([
    getYearVision(year),
    getSettingValue(HUNTER_NAME_KEY),
    getSetting(ONBOARDING_KEYS.hunterEnabled),
    exists(
      db
        .select({ id: goals.id })
        .from(goals)
        .where(
          and(
            eq(goals.level, "year"),
            ne(goals.status, "archived"),
            gte(goals.periodEnd, yearStart),
            lte(goals.periodStart, yearEnd),
          ),
        )
        .limit(1),
    ),
    exists(
      db
        .select({ id: trackers.id })
        .from(trackers)
        .where(notInArray(trackers.name, [...SEEDED_TRACKER_NAMES]))
        .limit(1),
    ),
    exists(db.select({ id: budgets.id }).from(budgets).limit(1)),
    exists(db.select({ id: finAccounts.id }).from(finAccounts).limit(1)),
    exists(
      db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.type, "expense"))
        .limit(1),
    ),
    exists(db.select({ id: workouts.id }).from(workouts).limit(1)),
    exists(db.select({ id: trackerLogs.id }).from(trackerLogs).limit(1)),
    exists(
      db
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.status, "done"))
        .limit(1),
    ),
    exists(
      db
        .select({ id: integrations.provider })
        .from(integrations)
        .where(
          and(eq(integrations.provider, GOOGLE_PROVIDER), isNotNull(integrations.tokensEncrypted)),
        )
        .limit(1),
    ),
  ]);

  return {
    year,
    theme: vision.theme,
    yearlyGoals: hasGoal ? 1 : 0,
    nonSeededTrackers: hasTracker ? 1 : 0,
    budgets: hasBudget ? 1 : 0,
    accounts: hasAccount ? 1 : 0,
    expenses: hasExpense ? 1 : 0,
    workoutsOrTrackerEntries: hasWorkout || hasTrackerLog ? 1 : 0,
    completedTasks: hasDoneTask ? 1 : 0,
    calendarConnected: hasCalendar,
    hunterName,
    hunterEnabled: hunterEnabledSetting !== "false",
  };
}

export type ChecklistWithXp = {
  items: OnboardingChecklistItem[];
  done: number;
  total: number;
  complete: boolean;
};

/**
 * Computes checklist items and awards their one-time XP. Safe to call on every
 * dashboard render: `award()` is idempotent per item and for the bonus.
 */
export async function syncOnboardingChecklist(): Promise<ChecklistWithXp> {
  const facts = await loadOnboardingChecklistFacts();
  const items = computeOnboardingChecklist(facts);

  for (const item of items) {
    if (!item.done) continue;
    await award({
      module: "onboarding",
      sourceId: checklistXpSourceId(item.key),
      reason: "onboarding.step",
      xp: CHECKLIST_STEP_XP,
    });
  }

  const progress = checklistProgress(items);
  if (progress.complete) {
    await award({
      module: "onboarding",
      sourceId: CHECKLIST_BONUS_SOURCE_ID,
      reason: "onboarding.complete",
      xp: CHECKLIST_BONUS_XP,
    });
  }

  return { items, ...progress };
}

/** Total XP a checklist state represents (items plus completion bonus). */
export function checklistCompletionXp(items: OnboardingChecklistItem[]): number {
  const progress = checklistProgress(items);
  const itemXp = items.filter((item) => item.done).length * CHECKLIST_STEP_XP;
  return itemXp + (progress.complete ? CHECKLIST_BONUS_XP : 0);
}
