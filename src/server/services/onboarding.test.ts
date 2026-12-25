import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let seedMod: typeof import("@/server/db/seed");
let onboardingMod: typeof import("./onboarding");
let libOnboarding: typeof import("@/lib/onboarding");
let catalog: typeof import("@/lib/onboarding-catalog");
let goalsService: typeof import("@/server/services/goals");
let hunterSettings: typeof import("@/server/gamification/hunterSettings");
let settingsMod: typeof import("@/server/settings");
let changelog: typeof import("@/lib/changelog");

const TABLES = [
  "external_activities",
  "alert_inbox",
  "achievements",
  "xp_events",
  "quests",
  "quest_templates",
  "personal_records",
  "workout_sets",
  "workouts",
  "exercises",
  "transactions",
  "budgets",
  "fin_transfers",
  "recurring_transactions",
  "fin_pockets",
  "fin_accounts",
  "inv_valuations",
  "inv_holdings",
  "savings_entries",
  "savings_goals",
  "categorize_rules",
  "fin_categories",
  "learning_sessions",
  "learning_notes",
  "learning_items",
  "learning_fields",
  "body_metrics",
  "tracker_logs",
  "trackers",
  "reviews",
  "wins",
  "daily_entries",
  "tasks",
  "goals",
  "vision",
  "areas",
  "calendar_events_cache",
  "integrations",
  "push_subscriptions",
  "reminder_settings",
  "job_runs",
];

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-onboarding-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  seedMod = await import("@/server/db/seed");
  onboardingMod = await import("./onboarding");
  libOnboarding = await import("@/lib/onboarding");
  catalog = await import("@/lib/onboarding-catalog");
  goalsService = await import("@/server/services/goals");
  hunterSettings = await import("@/server/gamification/hunterSettings");
  settingsMod = await import("@/server/settings");
  changelog = await import("@/lib/changelog");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };
});

beforeEach(() => {
  dbMod.sqlite.pragma("foreign_keys = OFF");
  for (const table of TABLES) dbMod.sqlite.prepare(`delete from ${table}`).run();
  dbMod.sqlite.prepare("delete from settings").run();
  dbMod.sqlite.pragma("foreign_keys = ON");
  seedMod.seedDefaults(dbMod.db);
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("template mapping and resume logic", () => {
  it("maps every goal template to the right area, unit and metric source", () => {
    const byId = new Map(catalog.GOAL_TEMPLATES.map((template) => [template.id, template]));
    expect(byId.get("train")).toMatchObject({
      title: "Train 150 times",
      targetValue: 150,
      unit: "sessions",
      metricSource: "gym.sessions.count",
      areaName: "Health",
    });
    expect(byId.get("save")).toMatchObject({
      title: "Save ₹5,00,000",
      targetValue: 500000,
      unit: "₹",
      metricSource: "finance.savings.total",
      areaName: "Finance",
    });
    expect(byId.get("study")).toMatchObject({
      title: "Study 200 hours",
      targetValue: 200,
      unit: "hours",
      metricSource: "learning.hours.sum",
      areaName: "Learning",
    });
    expect(byId.get("read")).toMatchObject({ unit: "books", areaName: "Learning" });
    expect(byId.get("run")).toMatchObject({ unit: "km", areaName: "Health" });
    expect(byId.get("posts")).toMatchObject({ unit: "posts", areaName: "Career" });

    const mapped = catalog.templateToGoal(byId.get("save")!, 2027);
    expect(mapped).toEqual({
      title: "Save ₹5,00,000",
      targetValue: 500000,
      unit: "₹",
      metricSource: "finance.savings.total",
      areaName: "Finance",
      periodStart: "2027-01-01",
      periodEnd: "2027-12-31",
    });
    expect(
      catalog.customGoalDraft({ title: "  Sketch weekly ", targetValue: 52 }, 2027),
    ).toMatchObject({
      title: "Sketch weekly",
      targetValue: 52,
      unit: "times",
      metricSource: null,
      periodStart: "2027-01-01",
      periodEnd: "2027-12-31",
    });
  });

  it("resumes at the next step and starts over after completion", () => {
    expect(catalog.resumeStep(null, null)).toBe(1);
    expect(catalog.resumeStep("pending", null)).toBe(1);
    expect(catalog.resumeStep("in_progress", 1)).toBe(2);
    expect(catalog.resumeStep("in_progress", 4)).toBe(5);
    expect(catalog.resumeStep("in_progress", 7)).toBe(7);
    expect(catalog.resumeStep("skipped", 2)).toBe(3);
    expect(catalog.resumeStep("completed", 7)).toBe(1);
    expect(catalog.resumeStep("in_progress", "not-a-number")).toBe(1);
  });

  it("normalizes custom area names and compares them case-insensitively", () => {
    expect(catalog.normalizeAreaName("  Creative   work \t ")).toBe("Creative work");
    expect(catalog.findAreaMatch(catalog.SEEDED_AREA_NAMES, "  hEaLtH ")).toBe("Health");
    expect(catalog.findAreaMatch(["Creativity"], "creativity")).toBe("Creativity");
    expect(catalog.findAreaMatch(["Creativity"], "   ")).toBeNull();
    expect(catalog.MAX_CUSTOM_AREAS).toBe(12);
  });

  it("computes readable budget suggestions from monthly income", () => {
    const totalPercent = catalog.BUDGET_SUGGESTIONS.reduce(
      (sum, suggestion) => sum + suggestion.percent,
      0,
    );
    expect(totalPercent).toBe(100);
    expect(catalog.suggestedBudgetPaise(10_000_000, 25)).toBe(2_500_000);
  });
});

describe("shouldShowWelcome", () => {
  it("shows the wizard for an empty seeded database only", async () => {
    expect(await libOnboarding.shouldShowWelcome()).toBe(true);
    expect(await libOnboarding.isDatabaseEmpty()).toBe(true);

    await dbMod.db.insert(schemaMod.goals).values({
      title: "Invented goal",
      level: "year",
      periodStart: "2027-01-01",
      periodEnd: "2027-12-31",
    });
    expect(await libOnboarding.shouldShowWelcome()).toBe(false);
    expect(await libOnboarding.isDatabaseEmpty()).toBe(false);
    await dbMod.db.delete(schemaMod.goals);

    await dbMod.db.insert(schemaMod.tasks).values({ title: "Invented task" });
    expect(await libOnboarding.shouldShowWelcome()).toBe(false);
    await dbMod.db.delete(schemaMod.tasks);

    await dbMod.db.insert(schemaMod.finAccounts).values({
      name: "Invented account",
      openingDate: "2027-01-01",
    });
    expect(await libOnboarding.shouldShowWelcome()).toBe(false);
    await dbMod.db.delete(schemaMod.finAccounts);

    await dbMod.db.insert(schemaMod.transactions).values({
      date: "2027-01-10",
      amountPaise: 1000,
      type: "expense",
    });
    expect(await libOnboarding.shouldShowWelcome()).toBe(false);
    await dbMod.db.delete(schemaMod.transactions);

    await dbMod.db.insert(schemaMod.trackers).values({
      name: "Invented custom tracker",
      kind: "bool",
    });
    expect(await libOnboarding.shouldShowWelcome()).toBe(false);
    await dbMod.db
      .delete(schemaMod.trackers)
      .where(eq(schemaMod.trackers.name, "Invented custom tracker"));
    expect(await libOnboarding.shouldShowWelcome()).toBe(true);
  });

  it("never shows the wizard once completed or skipped", async () => {
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "completed");
    expect(await libOnboarding.shouldShowWelcome()).toBe(false);
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "skipped");
    expect(await libOnboarding.shouldShowWelcome()).toBe(false);
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "in_progress");
    expect(await libOnboarding.shouldShowWelcome()).toBe(true);
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "pending");
    expect(await libOnboarding.shouldShowWelcome()).toBe(true);
  });
});

describe("idempotent wizard step creation", () => {
  it("does not seed personal trackers for a fresh database", async () => {
    expect(await dbMod.db.select().from(schemaMod.trackers)).toHaveLength(0);
    const areas = (await dbMod.db.select().from(schemaMod.areas)).map((row) => row.name).sort();
    expect(areas).toEqual(["Career", "Finance", "Health", "Hobbies", "Learning", "Relationships"]);
  });

  it("keeps selected areas, removes unselected seeded areas and adds custom ones once", async () => {
    const input = { selected: ["Health", "Finance"], custom: ["Creativity"] };
    await onboardingMod.saveAreasStep(input);
    await onboardingMod.saveAreasStep(input);
    const names = (await dbMod.db.select().from(schemaMod.areas)).map((row) => row.name).sort();
    expect(names).toEqual(["Creativity", "Finance", "Health"]);
  });

  it("collapses whitespace and deduplicates areas case-insensitively", async () => {
    await onboardingMod.saveAreasStep({
      selected: ["health", "Creative   Work"],
      custom: ["creative work", "Health"],
    });
    await onboardingMod.saveAreasStep({
      selected: ["Health"],
      custom: ["CREATIVE WORK", "  "],
    });
    const names = (await dbMod.db.select().from(schemaMod.areas)).map((row) => row.name).sort();
    expect(names).toEqual(["Creative Work", "Health"]);
  });

  it("removes a deselected custom area during onboarding when it has no content", async () => {
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "in_progress");
    await onboardingMod.saveAreasStep({
      selected: ["Health", "Creativity"],
      custom: ["Creativity"],
    });
    const result = await onboardingMod.saveAreasStep({ selected: ["Health"], custom: [] });
    expect(result.keptAreas).toEqual([]);
    const names = (await dbMod.db.select().from(schemaMod.areas)).map((row) => row.name);
    expect(names).not.toContain("Creativity");
    expect(names).toContain("Health");
  });

  it("keeps a deselected custom area with content and returns a notice instead of failing", async () => {
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "in_progress");
    await onboardingMod.saveAreasStep({
      selected: ["Health", "Creativity"],
      custom: ["Creativity"],
    });
    const [creative] = await dbMod.db
      .select()
      .from(schemaMod.areas)
      .where(eq(schemaMod.areas.name, "Creativity"));
    await dbMod.db.insert(schemaMod.goals).values({
      title: "Ship a sketchbook",
      areaId: creative.id,
      level: "year",
      periodStart: "2027-01-01",
      periodEnd: "2027-12-31",
    });

    const result = await onboardingMod.saveAreasStep({ selected: ["Health"], custom: [] });
    expect(result.keptAreas).toEqual(["Creativity"]);
    const [kept] = await dbMod.db
      .select()
      .from(schemaMod.areas)
      .where(eq(schemaMod.areas.name, "Creativity"));
    expect(kept).toBeTruthy();

    const actions = await import("@/app/(onboarding)/welcome/actions");
    const actionResult = await actions.saveStepAction(2, { selected: ["Health"], custom: [] });
    expect(actionResult.ok).toBe(true);
    if (actionResult.ok) expect(actionResult.notice).toContain("Creativity");
  });

  it("does not remove a deselected custom area outside onboarding", async () => {
    await onboardingMod.saveAreasStep({
      selected: ["Health", "Creativity"],
      custom: ["Creativity"],
    });
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "skipped");
    const result = await onboardingMod.saveAreasStep({ selected: ["Health"], custom: [] });
    expect(result.keptAreas).toEqual([]);
    const names = (await dbMod.db.select().from(schemaMod.areas)).map((row) => row.name);
    expect(names).toContain("Creativity");
  });

  it("caps custom areas at 12 and rejects long names without deleting seeded areas", async () => {
    const custom = Array.from({ length: 13 }, (_, index) => `Custom ${index + 1}`);
    await expect(onboardingMod.saveAreasStep({ selected: custom, custom: [] })).rejects.toThrow(
      "up to 12",
    );
    await expect(
      onboardingMod.saveAreasStep({ selected: ["Health"], custom: ["A".repeat(61)] }),
    ).rejects.toThrow("under 60");
    const names = (await dbMod.db.select().from(schemaMod.areas)).map((row) => row.name).sort();
    expect(names).toEqual(["Career", "Finance", "Health", "Hobbies", "Learning", "Relationships"]);
  });

  it("returns the custom-area cap as a friendly action error", async () => {
    const actions = await import("@/app/(onboarding)/welcome/actions");
    const custom = Array.from({ length: 13 }, (_, index) => `Extra ${index + 1}`);
    const result = await actions.saveStepAction(2, { selected: custom, custom });
    expect(result).toEqual({ ok: false, error: "You can add up to 12 custom areas." });
  });

  it("creates goals and theme once, linking the right area, unit and metric", async () => {
    await onboardingMod.saveAreasStep({
      selected: ["Health", "Finance", "Learning"],
      custom: [],
    });
    const input = {
      year: 2027,
      theme: "Build quietly, compound daily.",
      goals: [
        catalog.templateToGoal(catalog.GOAL_TEMPLATES[0], 2027),
        catalog.templateToGoal(catalog.GOAL_TEMPLATES[1], 2027),
        catalog.customGoalDraft({ title: "Finish a half marathon", targetValue: 1 }, 2027),
      ],
    };
    await onboardingMod.saveGoalsStep(input);
    await onboardingMod.saveGoalsStep(input);
    const rows = await dbMod.db.select().from(schemaMod.goals);
    expect(rows).toHaveLength(3);
    const train = rows.find((row) => row.title === "Train 150 times");
    expect(train).toMatchObject({
      targetValue: 150,
      unit: "sessions",
      metricSource: "gym.sessions.count",
    });
    const health = await dbMod.db
      .select()
      .from(schemaMod.areas)
      .where(eq(schemaMod.areas.name, "Health"));
    expect(train?.areaId).toBe(health[0].id);
    const save = rows.find((row) => row.title === "Save ₹5,00,000");
    expect(save).toMatchObject({
      targetValue: 500000,
      unit: "₹",
      metricSource: "finance.savings.total",
    });
    const vision = await goalsService.getYearVision(2027);
    expect(vision.theme).toBe("Build quietly, compound daily.");
  });

  it("creates trackers and the screen-time template once", async () => {
    const input = { presets: ["badminton", "water"], screenTime: true };
    await onboardingMod.saveTrackersStep(input);
    await onboardingMod.saveTrackersStep(input);
    const rows = await dbMod.db.select().from(schemaMod.trackers);
    const names = rows.map((row) => row.name);
    expect(names.filter((name) => name === "Water")).toHaveLength(1);
    expect(names.filter((name) => name === "YouTube")).toHaveLength(1);
    expect(names.filter((name) => name === "Badminton")).toHaveLength(1);
    const water = rows.find((row) => row.name === "Water");
    expect(water).toMatchObject({
      kind: "count",
      unit: "glasses",
      targetValue: 8,
      targetPeriod: "day",
    });
    const youtube = rows.find((row) => row.name === "YouTube");
    expect(youtube).toMatchObject({
      targetDirection: "at_most",
      kind: "duration",
      targetPeriod: "day",
    });
  });

  it("creates accounts, pockets and budgets once", async () => {
    const input = {
      accounts: [
        {
          name: "Invented savings",
          type: "savings" as const,
          openingBalancePaise: 2500000,
          last4: "4321",
          pocket: { name: "Friends trip fund", amountPaise: 500000 },
        },
      ],
      budgets: [{ categoryName: "Food", limitPaise: 1200000 }],
    };
    await onboardingMod.saveMoneyStep(input);
    await onboardingMod.saveMoneyStep(input);
    const accounts = await dbMod.db.select().from(schemaMod.finAccounts);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({
      name: "Invented savings",
      last4: "4321",
      openingBalancePaise: 2500000,
    });
    const pockets = await dbMod.db.select().from(schemaMod.finPockets);
    expect(pockets).toHaveLength(1);
    expect(pockets[0]).toMatchObject({
      name: "Friends trip fund",
      ownership: "others",
      openingPaise: 500000,
    });
    const budgets = await dbMod.db.select().from(schemaMod.budgets);
    expect(budgets).toHaveLength(1);
    expect(budgets[0].limitPaise).toBe(1200000);
  });

  it("saves the Hunter switch and player name", async () => {
    await onboardingMod.saveHunterStep({ enabled: false, playerName: "Arjun" });
    expect(await onboardingMod.isHunterEnabled()).toBe(false);
    expect(await hunterSettings.getHunterName()).toBe("Arjun");
    await onboardingMod.saveHunterStep({ enabled: true, playerName: "Arjun" });
    expect(await onboardingMod.isHunterEnabled()).toBe(true);
  });

  it("records progress and completes the wizard", async () => {
    await onboardingMod.completeStep(3);
    let state = await onboardingMod.getOnboardingState();
    expect(state.status).toBe("in_progress");
    expect(state.lastCompleted).toBe(3);
    expect(state.resumeStep).toBe(4);
    await onboardingMod.skipOnboarding();
    state = await onboardingMod.getOnboardingState();
    expect(state.status).toBe("skipped");
    await onboardingMod.completeOnboarding();
    state = await onboardingMod.getOnboardingState();
    expect(state.status).toBe("completed");
    expect(state.lastCompleted).toBe(7);
  });
});

describe("resetUserData", () => {
  it("refuses to reset without the sample-data flag and leaves every row intact", async () => {
    await onboardingMod.saveAreasStep({ selected: ["Health", "Finance"], custom: ["Creativity"] });
    await onboardingMod.saveGoalsStep({
      year: 2027,
      theme: "Invented theme",
      goals: [catalog.templateToGoal(catalog.GOAL_TEMPLATES[0], 2027)],
    });
    await onboardingMod.saveTrackersStep({ presets: ["water"], screenTime: true });
    await onboardingMod.saveMoneyStep({
      accounts: [
        {
          name: "Invented wallet",
          type: "wallet",
          openingBalancePaise: 100000,
          pocket: null,
        },
      ],
      budgets: [{ categoryName: "Food", limitPaise: 500000 }],
    });
    await dbMod.db.insert(schemaMod.tasks).values({ title: "Keep me" });
    await dbMod.db.insert(schemaMod.transactions).values({
      date: "2027-01-10",
      amountPaise: 500,
      type: "expense",
    });
    await dbMod.db
      .insert(schemaMod.integrations)
      .values({ provider: "google", tokensEncrypted: "x" });

    const countsBefore = {
      goals: (await dbMod.db.select().from(schemaMod.goals)).length,
      tasks: (await dbMod.db.select().from(schemaMod.tasks)).length,
      transactions: (await dbMod.db.select().from(schemaMod.transactions)).length,
      accounts: (await dbMod.db.select().from(schemaMod.finAccounts)).length,
      budgets: (await dbMod.db.select().from(schemaMod.budgets)).length,
      trackers: (await dbMod.db.select().from(schemaMod.trackers)).length,
      areas: (await dbMod.db.select().from(schemaMod.areas)).length,
      integrations: (await dbMod.db.select().from(schemaMod.integrations)).length,
    };
    expect(countsBefore.goals).toBe(1);
    expect(countsBefore.tasks).toBe(1);
    expect(countsBefore.integrations).toBe(1);

    await expect(onboardingMod.resetUserData()).rejects.toThrow(/sample data/i);

    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.sampleData)).toBeNull();
    expect((await dbMod.db.select().from(schemaMod.goals)).length).toBe(countsBefore.goals);
    expect((await dbMod.db.select().from(schemaMod.tasks)).length).toBe(countsBefore.tasks);
    expect((await dbMod.db.select().from(schemaMod.transactions)).length).toBe(
      countsBefore.transactions,
    );
    expect((await dbMod.db.select().from(schemaMod.finAccounts)).length).toBe(
      countsBefore.accounts,
    );
    expect((await dbMod.db.select().from(schemaMod.budgets)).length).toBe(countsBefore.budgets);
    expect((await dbMod.db.select().from(schemaMod.trackers)).length).toBe(countsBefore.trackers);
    expect((await dbMod.db.select().from(schemaMod.areas)).length).toBe(countsBefore.areas);
    expect((await dbMod.db.select().from(schemaMod.integrations)).length).toBe(
      countsBefore.integrations,
    );
  });

  it("startFreshAction returns a friendly error when sample data is not loaded", async () => {
    const actions = await import("@/app/(onboarding)/welcome/actions");
    expect(await actions.startFreshAction()).toEqual({
      ok: false,
      error: "Start fresh is only available while you're viewing sample data.",
    });
  });

  it("clears planner tables in one transaction and restores first-boot defaults while keeping settings", async () => {
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.status, "skipped");
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.hunterEnabled, "false");
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.sampleData, "1");
    await settingsMod.setSetting("timezone", "Asia/Singapore");
    await onboardingMod.saveAreasStep({ selected: ["Health", "Finance"], custom: ["Creativity"] });
    await onboardingMod.saveGoalsStep({
      year: 2027,
      theme: "Invented theme",
      goals: [catalog.templateToGoal(catalog.GOAL_TEMPLATES[0], 2027)],
    });
    await onboardingMod.saveTrackersStep({ presets: ["water"], screenTime: true });
    await onboardingMod.saveMoneyStep({
      accounts: [
        {
          name: "Invented wallet",
          type: "wallet",
          openingBalancePaise: 100000,
          pocket: { name: "Shared cash", amountPaise: 10000 },
        },
      ],
      budgets: [{ categoryName: "Food", limitPaise: 500000 }],
    });
    await dbMod.db.insert(schemaMod.tasks).values({ title: "Sample task" });
    await dbMod.db.insert(schemaMod.transactions).values({
      date: "2027-01-10",
      amountPaise: 500,
      type: "expense",
    });
    await onboardingMod.saveHunterStep({ enabled: false, playerName: "Arjun" });

    await onboardingMod.resetUserData();

    const goalRows = await dbMod.db.select().from(schemaMod.goals);
    const taskRows = await dbMod.db.select().from(schemaMod.tasks);
    const txRows = await dbMod.db.select().from(schemaMod.transactions);
    const accountRows = await dbMod.db.select().from(schemaMod.finAccounts);
    const budgetRows = await dbMod.db.select().from(schemaMod.budgets);
    const trackerRows = await dbMod.db.select().from(schemaMod.trackers);
    const areaRows = await dbMod.db.select().from(schemaMod.areas);
    const categoryRows = await dbMod.db.select().from(schemaMod.finCategories);
    const templateRows = await dbMod.db.select().from(schemaMod.questTemplates);
    expect(goalRows).toHaveLength(0);
    expect(taskRows).toHaveLength(0);
    expect(txRows).toHaveLength(0);
    expect(accountRows).toHaveLength(0);
    expect(budgetRows).toHaveLength(0);
    expect(trackerRows).toHaveLength(0);
    expect(areaRows.map((row) => row.name).sort()).toEqual([
      "Career",
      "Finance",
      "Health",
      "Hobbies",
      "Learning",
      "Relationships",
    ]);
    expect(categoryRows).toHaveLength(18);
    expect(templateRows).toHaveLength(1);
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.sampleData)).toBeNull();
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.status)).toBe("skipped");
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.hunterEnabled)).toBe("false");
    expect(await settingsMod.getSetting("timezone")).toBe("Asia/Singapore");
    expect(await hunterSettings.getHunterName()).toBe("Arjun");
  });
});

describe("loadSampleData", () => {
  it("loads sample data into an empty planner once and refuses when already flagged", async () => {
    const first = await onboardingMod.loadSampleData();
    expect(first).toEqual({ ok: true });
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.sampleData)).toBe("1");
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.status)).toBe("skipped");
    expect((await dbMod.db.select().from(schemaMod.goals)).length).toBeGreaterThan(0);

    const second = await onboardingMod.loadSampleData();
    expect(second.ok).toBe(false);
    expect(second.error).toMatch(/already/i);
  });

  it("refuses when the sample flag is already 1 even with an empty database", async () => {
    await settingsMod.setSetting(catalog.ONBOARDING_KEYS.sampleData, "1");
    const result = await onboardingMod.loadSampleData();
    expect(result).toEqual({ ok: false, error: "Sample data is already loaded." });
    expect((await dbMod.db.select().from(schemaMod.goals)).length).toBe(0);
  });

  it("refuses when the database already has planner data and no sample flag", async () => {
    await dbMod.db.insert(schemaMod.tasks).values({ title: "Invented task" });
    const result = await onboardingMod.loadSampleData();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/empty planner/i);
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.sampleData)).toBeNull();
    expect((await dbMod.db.select().from(schemaMod.goals)).length).toBe(0);
  });
});

describe("setup completion hides What's new", () => {
  it("stores the current changelog version when completing the wizard", async () => {
    await onboardingMod.completeOnboarding();
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.status)).toBe("completed");
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.whatsnewSeenVersion)).toBe(
      changelog.CHANGELOG_VERSION,
    );
  });

  it("stores the current changelog version when skipping the wizard", async () => {
    await onboardingMod.skipOnboarding();
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.status)).toBe("skipped");
    expect(await settingsMod.getSetting(catalog.ONBOARDING_KEYS.whatsnewSeenVersion)).toBe(
      changelog.CHANGELOG_VERSION,
    );
  });
});
