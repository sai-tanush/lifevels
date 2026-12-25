import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, getUserDb } from "@/server/db/context";
import {
  achievements,
  alertInbox,
  areas,
  bodyMetrics,
  budgets,
  calendarEventsCache,
  categorizeRules,
  dailyEntries,
  exercises,
  externalActivities,
  finAccounts,
  finCategories,
  finPockets,
  finTransfers,
  goals,
  integrations,
  invHoldings,
  invValuations,
  jobRuns,
  learningFields,
  learningItems,
  learningNotes,
  learningSessions,
  personalRecords,
  pushSubscriptions,
  questTemplates,
  quests,
  recurringTransactions,
  reminderSettings,
  reviews,
  savingsEntries,
  savingsGoals,
  settings,
  tasks,
  trackerLogs,
  trackers,
  transactions,
  vision,
  wins,
  workoutSets,
  workouts,
  xpEvents,
  type Tracker,
} from "@/server/db/schema";
import { seedDefaults } from "@/server/db/seed";
import { todayISO, yearPeriod } from "@/lib/dates";
import {
  MAX_AREA_NAME_LENGTH,
  MAX_CUSTOM_AREAS,
  ONBOARDING_KEYS,
  SEEDED_AREAS,
  TRACKER_PRESETS,
  areaNameKey,
  isValidTimeZone,
  normalizeAreaName,
  plannerYearFor,
  resumeStep,
  type AreaSelectionInput,
  type GoalDraft,
  type GoalStepInput,
  type HunterStepInput,
  type MoneyStepInput,
  type OnboardingSummary,
  type TrackerStepInput,
} from "@/lib/onboarding-catalog";
import { getAppSettings, getSetting, setSetting } from "@/server/settings";
import { getYearVision, saveYearVision } from "@/server/services/goals";
import { createGoal } from "@/server/services/goals";
import { createAccount, createPocket } from "@/server/services/accounts";
import { upsertBudget } from "@/server/services/finance";
import { SCREEN_TIME_TEMPLATE } from "@/server/services/trackers";
import { getHunterName, setHunterName } from "@/server/gamification/hunterSettings";
import type { AppDatabase } from "@/server/db/client";
import { seedDemoData } from "@/server/services/demo-seed";
import { isDatabaseEmpty } from "@/lib/onboarding";
import { markUserTrackerCreated } from "@/server/services/tracker-seed";
import { CHANGELOG_VERSION } from "@/lib/changelog";

export class OnboardingActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OnboardingActionError";
  }
}

export type OnboardingState = {
  status: string | null;
  lastCompleted: number | null;
  resumeStep: number;
  hunterEnabled: boolean;
  sampleData: boolean;
};

export async function getOnboardingState(): Promise<OnboardingState> {
  const [status, step, hunter, sample] = await Promise.all([
    getSetting(ONBOARDING_KEYS.status),
    getSetting(ONBOARDING_KEYS.step),
    getSetting(ONBOARDING_KEYS.hunterEnabled),
    getSetting(ONBOARDING_KEYS.sampleData),
  ]);
  const parsedStep = Number(step);
  const lastCompleted = Number.isFinite(parsedStep) && parsedStep >= 1 ? parsedStep : null;
  return {
    status,
    lastCompleted,
    resumeStep: resumeStep(status, lastCompleted),
    hunterEnabled: hunter !== "false",
    sampleData: sample === "1",
  };
}

export async function isHunterEnabled(): Promise<boolean> {
  return (await getSetting(ONBOARDING_KEYS.hunterEnabled)) !== "false";
}

export async function saveWelcomeStep(input: { timezone: string }): Promise<void> {
  if (!isValidTimeZone(input.timezone)) throw new Error("Choose a valid timezone.");
  await setSetting("timezone", input.timezone);
  await setSetting("week_start", "1");
  await setSetting("currency", "INR");
}

export async function completeStep(step: number): Promise<void> {
  const bounded = Math.max(1, Math.min(7, Math.floor(step)));
  await setSetting(ONBOARDING_KEYS.step, String(bounded));
  await setSetting(ONBOARDING_KEYS.status, "in_progress");
}

export async function skipOnboarding(): Promise<void> {
  await setSetting(ONBOARDING_KEYS.status, "skipped");
  await setSetting(ONBOARDING_KEYS.whatsnewSeenVersion, CHANGELOG_VERSION);
}

export async function completeOnboarding(): Promise<void> {
  await setSetting(ONBOARDING_KEYS.step, "7");
  await setSetting(ONBOARDING_KEYS.status, "completed");
  await setSetting(ONBOARDING_KEYS.whatsnewSeenVersion, CHANGELOG_VERSION);
}

async function findAreaId(name: string | null | undefined): Promise<string | null> {
  if (!name) return null;
  const db = await getDb();
  const [row] = await db.select({ id: areas.id }).from(areas).where(eq(areas.name, name)).limit(1);
  return row?.id ?? null;
}

async function ensureSeededArea(name: string): Promise<string | null> {
  const db = await getDb();
  const existing = await findAreaId(name);
  if (existing) return existing;
  const seed = SEEDED_AREAS.find((area) => area.name === name);
  if (!seed) return null;
  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${areas.sortOrder}), 0)` })
    .from(areas);
  await db
    .insert(areas)
    .values({ ...seed, sortOrder: Number(maxRow?.max ?? 0) + 1 })
    .onConflictDoNothing();
  return findAreaId(name);
}

async function areaHasContent(areaId: string): Promise<boolean> {
  const db = await getDb();
  const [goal, task, tracker, win, areaVision] = await Promise.all([
    db.select({ id: goals.id }).from(goals).where(eq(goals.areaId, areaId)).limit(1),
    db.select({ id: tasks.id }).from(tasks).where(eq(tasks.areaId, areaId)).limit(1),
    db.select({ id: trackers.id }).from(trackers).where(eq(trackers.areaId, areaId)).limit(1),
    db.select({ id: wins.id }).from(wins).where(eq(wins.areaId, areaId)).limit(1),
    db.select({ id: vision.id }).from(vision).where(eq(vision.areaId, areaId)).limit(1),
  ]);
  return [goal, task, tracker, win, areaVision].some((rows) => rows.length > 0);
}

export type AreasStepResult = { keptAreas: string[] };

export async function saveAreasStep(input: AreaSelectionInput): Promise<AreasStepResult> {
  const db = await getDb();
  const selected = input.selected.map((name) => normalizeAreaName(name)).filter(Boolean);
  const seededByKey = new Map(SEEDED_AREAS.map((area) => [areaNameKey(area.name), area.name]));
  const selectedSeeded = new Set<string>();
  for (const name of selected) {
    if (name.length > MAX_AREA_NAME_LENGTH) {
      throw new OnboardingActionError("Keep it under 60 characters.");
    }
    const seeded = seededByKey.get(areaNameKey(name));
    if (seeded) selectedSeeded.add(seeded);
  }
  const customByKey = new Map<string, string>();
  for (const raw of [...selected, ...input.custom]) {
    const name = normalizeAreaName(raw);
    if (!name) continue;
    if (name.length > MAX_AREA_NAME_LENGTH) {
      throw new OnboardingActionError("Keep it under 60 characters.");
    }
    const key = areaNameKey(name);
    if (seededByKey.has(key)) continue;
    if (!customByKey.has(key)) customByKey.set(key, name);
  }
  if (customByKey.size > MAX_CUSTOM_AREAS) {
    throw new OnboardingActionError("You can add up to 12 custom areas.");
  }
  for (const seed of SEEDED_AREAS) {
    if (selectedSeeded.has(seed.name)) {
      await ensureSeededArea(seed.name);
    } else {
      await db.delete(areas).where(eq(areas.name, seed.name));
    }
  }
  const existingKeys = new Set(
    (await db.select({ name: areas.name }).from(areas)).map((row) => areaNameKey(row.name)),
  );
  for (const name of customByKey.values()) {
    const key = areaNameKey(name);
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    await db.insert(areas).values({ name, icon: "circle", color: "gray" }).onConflictDoNothing();
  }
  const status = await getSetting(ONBOARDING_KEYS.status);
  const onboardingActive = status === "pending" || status === "in_progress";
  const keptAreas: string[] = [];
  if (onboardingActive) {
    const desiredKeys = new Set(customByKey.keys());
    const areaRows = await db.select({ id: areas.id, name: areas.name }).from(areas);
    for (const area of areaRows) {
      const key = areaNameKey(area.name);
      if (seededByKey.has(key) || desiredKeys.has(key)) continue;
      if (await areaHasContent(area.id)) {
        keptAreas.push(area.name);
      } else {
        await db.delete(areas).where(eq(areas.id, area.id));
      }
    }
  }
  return { keptAreas };
}

async function ensureGoal(goal: GoalDraft): Promise<boolean> {
  const db = await getDb();
  const title = goal.title.trim();
  if (!title) return false;
  const [existing] = await db
    .select({ id: goals.id })
    .from(goals)
    .where(and(eq(goals.title, title), eq(goals.level, "year")))
    .limit(1);
  if (existing) return false;
  const areaId = await findAreaId(goal.areaName);
  await createGoal({
    title,
    level: "year",
    periodStart: goal.periodStart,
    periodEnd: goal.periodEnd,
    status: "active",
    areaId,
    targetValue: goal.targetValue,
    unit: goal.unit,
    metricSource: goal.metricSource,
  });
  return true;
}

export async function saveGoalsStep(input: GoalStepInput): Promise<void> {
  const year = Math.floor(input.year);
  if (!Number.isFinite(year) || year < 2024 || year > 2100) throw new Error("Choose a valid year.");
  if (input.goals.length > 3) throw new Error("Pick up to three yearly goals.");
  const existingVision = await getYearVision(year);
  await saveYearVision(year, input.theme.trim().slice(0, 200), existingVision.statement);
  for (const goal of input.goals) {
    await ensureGoal({ ...goal, periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` });
  }
}

async function ensureTracker(
  input: {
    name: string;
    icon: string;
    areaName: string | null;
    kind: Tracker["kind"];
    unit: string;
    targetValue: number;
    targetPeriod: Tracker["targetPeriod"];
    targetDirection: Tracker["targetDirection"];
  },
  sortOrder: number,
): Promise<boolean> {
  const db = await getDb();
  const [existing] = await db
    .select({ id: trackers.id })
    .from(trackers)
    .where(eq(trackers.name, input.name))
    .limit(1);
  if (existing) return false;
  const areaId = await findAreaId(input.areaName);
  await db.insert(trackers).values({
    name: input.name,
    icon: input.icon,
    areaId,
    kind: input.kind,
    unit: input.unit,
    targetValue: input.targetValue,
    targetPeriod: input.targetPeriod,
    targetDirection: input.targetDirection,
    sortOrder,
  });
  await markUserTrackerCreated(db);
  return true;
}

export async function saveTrackersStep(input: TrackerStepInput): Promise<void> {
  const db = await getDb();
  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${trackers.sortOrder}), 0)` })
    .from(trackers);
  let order = Number(maxRow?.max ?? 0);
  const presetIds = new Set(input.presets);
  for (const preset of TRACKER_PRESETS) {
    if (!presetIds.has(preset.id)) continue;
    order += 1;
    await ensureTracker(
      {
        name: preset.name,
        icon: preset.icon,
        areaName: preset.areaName,
        kind: preset.kind,
        unit: preset.unit,
        targetValue: preset.targetValue,
        targetPeriod: preset.targetPeriod,
        targetDirection: preset.targetDirection,
      },
      order,
    );
  }
  if (input.screenTime) {
    for (const preset of SCREEN_TIME_TEMPLATE) {
      order += 1;
      await ensureTracker(
        {
          name: preset.name,
          icon: preset.icon,
          areaName: "Health",
          kind: preset.kind,
          unit: preset.unit,
          targetValue: preset.targetValue,
          targetPeriod: preset.targetPeriod,
          targetDirection: preset.targetDirection,
        },
        order,
      );
    }
  }
}

const ACCOUNT_COLORS = ["blue", "green", "purple", "yellow", "orange", "pink"] as const;

export async function saveMoneyStep(input: MoneyStepInput): Promise<void> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const currentMonth = today.slice(0, 7);

  for (let index = 0; index < input.accounts.length; index += 1) {
    const draft = input.accounts[index];
    const name = draft.name.trim();
    if (!name) continue;
    let [account] = await db.select().from(finAccounts).where(eq(finAccounts.name, name)).limit(1);
    if (!account) {
      account = await createAccount({
        name,
        type: draft.type,
        institution: null,
        last4: draft.last4?.trim() || null,
        openingBalancePaise: Math.max(0, Math.round(draft.openingBalancePaise)),
        openingDate: today,
        color: ACCOUNT_COLORS[index % ACCOUNT_COLORS.length],
        note: null,
      });
    }
    const pocket = draft.pocket;
    if (pocket && pocket.name.trim()) {
      const [existingPocket] = await db
        .select({ id: finPockets.id })
        .from(finPockets)
        .where(and(eq(finPockets.accountId, account.id), eq(finPockets.name, pocket.name.trim())))
        .limit(1);
      if (!existingPocket) {
        await createPocket({
          accountId: account.id,
          name: pocket.name.trim(),
          ownership: "others",
          openingPaise: Math.max(0, Math.round(pocket.amountPaise)),
          note: "Held for someone else",
        });
      }
    }
  }

  if (input.budgets.length > 0) {
    const categoryRows = await db
      .select()
      .from(finCategories)
      .where(eq(finCategories.type, "expense"));
    const byName = new Map(categoryRows.map((row) => [row.name, row]));
    for (const budget of input.budgets) {
      const category = byName.get(budget.categoryName);
      if (!category) continue;
      const limit = Math.round(budget.limitPaise);
      if (!(limit > 0)) continue;
      await upsertBudget(category.id, currentMonth, limit);
    }
  }
}

export async function saveHunterStep(input: HunterStepInput): Promise<void> {
  await setSetting(ONBOARDING_KEYS.hunterEnabled, input.enabled ? "true" : "false");
  const name = input.playerName.trim().slice(0, 40);
  if (name) await setHunterName(name);
}

export async function getOnboardingSummary(): Promise<OnboardingSummary> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const year = plannerYearFor(today);
  const { start } = yearPeriod(year);
  const month = today.slice(0, 7);
  const [
    areaRows,
    goalRows,
    trackerRows,
    accountRows,
    budgetRows,
    vision,
    hunterEnabled,
    hunterName,
  ] = await Promise.all([
    db.select({ name: areas.name }).from(areas).orderBy(asc(areas.sortOrder), asc(areas.name)),
    db
      .select({ title: goals.title })
      .from(goals)
      .where(and(eq(goals.level, "year"), eq(goals.periodStart, start)))
      .orderBy(asc(goals.sortOrder), asc(goals.createdAt)),
    db
      .select({ name: trackers.name })
      .from(trackers)
      .orderBy(asc(trackers.sortOrder), asc(trackers.name)),
    db
      .select({ name: finAccounts.name })
      .from(finAccounts)
      .where(eq(finAccounts.archived, false))
      .orderBy(asc(finAccounts.sortOrder), asc(finAccounts.name)),
    db
      .select({ categoryName: finCategories.name, limitPaise: budgets.limitPaise })
      .from(budgets)
      .innerJoin(finCategories, eq(budgets.categoryId, finCategories.id))
      .where(eq(budgets.month, month))
      .orderBy(asc(finCategories.sortOrder), asc(finCategories.name)),
    getYearVision(year),
    isHunterEnabled(),
    getHunterName(),
  ]);
  return {
    areas: areaRows.map((row) => row.name),
    goals: goalRows.map((row) => row.title),
    trackers: trackerRows.map((row) => row.name),
    accounts: accountRows.map((row) => row.name),
    budgets: budgetRows,
    hunterEnabled,
    hunterName,
    theme: vision.theme,
  };
}

export async function loadSampleData(): Promise<{ ok: boolean; error?: string }> {
  if ((await getSetting(ONBOARDING_KEYS.sampleData)) === "1") {
    return { ok: false, error: "Sample data is already loaded." };
  }
  if (!(await isDatabaseEmpty())) {
    return { ok: false, error: "Sample data can only be loaded into an empty planner." };
  }
  const db = await getDb();
  await seedDemoData(db, { days: 90 });
  await setSetting(ONBOARDING_KEYS.sampleData, "1");
  await setSetting(ONBOARDING_KEYS.status, "skipped");
  await setSetting(ONBOARDING_KEYS.whatsnewSeenVersion, CHANGELOG_VERSION);
  return { ok: true };
}

/**
 * Removes everything in the user's planner and restores the first-boot seed
 * defaults in one transaction. Only allowed while sample data is loaded
 * (`onboarding.sample_data=1`), which is cleared in the same transaction.
 * Settings (timezone, onboarding keys, Hunter preferences) stay.
 */
export async function resetUserData(): Promise<void> {
  if ((await getSetting(ONBOARDING_KEYS.sampleData)) !== "1") {
    throw new OnboardingActionError(
      "Start fresh is only available while you're viewing sample data.",
    );
  }
  const userDb = await getUserDb();
  userDb.db.transaction((tx) => {
    const table = tx as unknown as AppDatabase;
    const deletes = [
      externalActivities,
      alertInbox,
      achievements,
      xpEvents,
      quests,
      questTemplates,
      personalRecords,
      workoutSets,
      workouts,
      exercises,
      transactions,
      budgets,
      finTransfers,
      recurringTransactions,
      finPockets,
      finAccounts,
      invValuations,
      invHoldings,
      savingsEntries,
      savingsGoals,
      categorizeRules,
      finCategories,
      learningSessions,
      learningNotes,
      learningItems,
      learningFields,
      bodyMetrics,
      trackerLogs,
      trackers,
      reviews,
      wins,
      dailyEntries,
      tasks,
      goals,
      vision,
      areas,
      calendarEventsCache,
      integrations,
      pushSubscriptions,
      reminderSettings,
      jobRuns,
    ] as const;
    for (const tableRef of deletes) {
      tx.delete(tableRef).run();
    }
    tx.delete(settings).where(eq(settings.key, ONBOARDING_KEYS.sampleData)).run();
    seedDefaults(table);
  });
}
