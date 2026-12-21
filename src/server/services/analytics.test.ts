import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let analyticsMod: typeof import("./analytics");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvel-analytics-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  analyticsMod = await import("./analytics");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };

  await dbMod.db.insert(schemaMod.tasks).values([
    {
      title: "Done in December",
      status: "done",
      doneAt: new Date("2026-12-10T10:00:00+05:30"),
      dueDate: "2026-12-10",
    },
    {
      title: "Done in November",
      status: "done",
      doneAt: new Date("2026-11-20T10:00:00+05:30"),
      dueDate: "2026-11-20",
    },
    { title: "Open task", status: "todo", dueDate: "2026-12-12" },
  ]);

  await dbMod.db.insert(schemaMod.wins).values([
    { date: "2026-12-05", text: "December win one" },
    { date: "2026-12-20", text: "December win two" },
    { date: "2026-11-25", text: "November win" },
  ]);

  await dbMod.db.insert(schemaMod.workouts).values([
    { date: "2026-12-02", type: "strength", durationMin: 30 },
    { date: "2026-12-15", type: "cardio", durationMin: 20 },
    { date: "2026-11-28", type: "strength", durationMin: 45 },
  ]);

  const [field] = await dbMod.db
    .insert(schemaMod.learningFields)
    .values({ name: "Analytics Field" })
    .returning();
  await dbMod.db.insert(schemaMod.learningSessions).values([
    { fieldId: field.id, date: "2026-12-03", minutes: 60 },
    { fieldId: field.id, date: "2026-11-28", minutes: 120 },
  ]);

  await dbMod.db.insert(schemaMod.finCategories).values({
    name: "Analytics Expense Cat",
    type: "expense",
  });
  const [expenseCategory] = await dbMod.db
    .select()
    .from(schemaMod.finCategories)
    .limit(1);
  await dbMod.db.insert(schemaMod.transactions).values([
    {
      date: "2026-12-10",
      amountPaise: 5_000_000,
      type: "income",
      categoryId: null,
    },
    {
      date: "2026-12-12",
      amountPaise: 2_000_000,
      type: "expense",
      categoryId: expenseCategory.id,
    },
    {
      date: "2026-11-12",
      amountPaise: 900_000,
      type: "expense",
      categoryId: expenseCategory.id,
    },
  ]);

  await dbMod.db.insert(schemaMod.xpEvents).values({
    ts: new Date("2026-12-10T12:00:00+05:30"),
    module: "gym",
    sourceId: "analytics-xp",
    reason: "seed",
    xp: 100,
  });

  const [tracker] = await dbMod.db
    .insert(schemaMod.trackers)
    .values({ name: "Analytics Tracker", kind: "count", unit: "pages", targetValue: 10 })
    .returning();
  await dbMod.db.insert(schemaMod.trackerLogs).values([
    { trackerId: tracker.id, date: "2026-12-05", value: 10 },
    { trackerId: tracker.id, date: "2026-12-06", value: 5 },
    { trackerId: tracker.id, date: "2026-11-10", value: 7 },
  ]);

  await dbMod.db.insert(schemaMod.bodyMetrics).values([
    { date: "2026-12-01", weight: 72 },
    { date: "2026-12-15", weight: 71 },
  ]);

  await dbMod.db.insert(schemaMod.dailyEntries).values([
    { date: "2026-12-10", mood: 4, energy: 3 },
    { date: "2026-12-11", mood: 2, energy: 4 },
  ]);
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("resolveAnalyticsRange", () => {
  it("builds week, month, quarter and year ranges with previous periods", () => {
    const week = analyticsMod.resolveAnalyticsRange({ range: "week" }, "2026-12-20");
    expect(week).toMatchObject({
      key: "week",
      start: "2026-12-14",
      end: "2026-12-20",
      days: 7,
      bucket: "day",
      elapsedPct: 100,
      compare: true,
    });
    expect(week.previous).toEqual({ start: "2026-12-07", end: "2026-12-13" });

    const month = analyticsMod.resolveAnalyticsRange({ range: "month" }, "2026-12-20");
    expect(month).toMatchObject({
      key: "month",
      start: "2026-12-01",
      end: "2026-12-31",
      days: 31,
      bucket: "week",
    });
    expect(month.previous).toEqual({ start: "2026-11-01", end: "2026-11-30" });

    const quarter = analyticsMod.resolveAnalyticsRange({ range: "quarter" }, "2026-12-20");
    expect(quarter).toMatchObject({
      key: "quarter",
      start: "2026-10-01",
      end: "2026-12-31",
      label: "Q4 2026",
    });
    expect(quarter.previous).toEqual({ start: "2026-07-01", end: "2026-09-30" });

    const q1 = analyticsMod.resolveAnalyticsRange({ range: "quarter" }, "2027-02-10");
    expect(q1).toMatchObject({ start: "2027-01-01", end: "2027-03-31", label: "Q1 2027" });
    expect(q1.previous).toEqual({ start: "2026-10-01", end: "2026-12-31" });

    const year = analyticsMod.resolveAnalyticsRange({ range: "year" }, "2026-12-20");
    expect(year).toMatchObject({
      key: "year",
      start: "2026-01-01",
      end: "2026-12-31",
      days: 365,
      bucket: "month",
    });
    expect(year.previous).toEqual({ start: "2025-01-01", end: "2025-12-31" });

    const leapYear = analyticsMod.resolveAnalyticsRange({ range: "year" }, "2028-06-01");
    expect(leapYear.days).toBe(366);
  });

  it("handles custom ranges, invalid custom input and compare=0", () => {
    const custom = analyticsMod.resolveAnalyticsRange(
      { range: "custom", from: "2026-12-01", to: "2026-12-05", compare: "0" },
      "2026-12-20",
    );
    expect(custom).toMatchObject({
      key: "custom",
      start: "2026-12-01",
      end: "2026-12-05",
      days: 5,
      bucket: "day",
      compare: false,
    });
    expect(custom.previous).toEqual({ start: "2026-11-26", end: "2026-11-30" });

    const invalid = analyticsMod.resolveAnalyticsRange(
      { range: "custom", from: "2026-12-10", to: "2026-12-01" },
      "2026-12-20",
    );
    expect(invalid.key).toBe("year");
    expect(invalid.start).toBe("2026-01-01");
    expect(invalid.end).toBe("2026-12-31");

    const capped = analyticsMod.resolveAnalyticsRange(
      { range: "custom", from: "2020-01-01", to: "2026-12-31" },
      "2026-12-20",
    );
    expect(capped.days).toBe(731);
    expect(capped.start).toBe("2024-12-31");
  });

  it("parses tabs and falls back to overview", () => {
    expect(analyticsMod.parseAnalyticsTab("habits")).toBe("habits");
    expect(analyticsMod.parseAnalyticsTab("finance")).toBe("finance");
    expect(analyticsMod.parseAnalyticsTab("nope")).toBe("overview");
    expect(analyticsMod.parseAnalyticsTab(undefined)).toBe("overview");
  });
});

const rangeParams = {
  range: "custom",
  from: "2026-12-01",
  to: "2026-12-31",
  compare: "0",
} as const;

describe("getAnalyticsData aggregation with seeded data", () => {
  it("aggregates overview tiles for a custom range", async () => {
    const data = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "overview" });
    expect(data.range.key).toBe("custom");
    expect(data.tab).toBe("overview");
    const tiles = data.overview?.tiles;
    expect(tiles?.tasks.current).toBe(1);
    expect(tiles?.wins.current).toBe(2);
    expect(tiles?.gym.current).toBe(2);
    expect(tiles?.study.current).toBe(60);
    expect(tiles?.study.sparkMinutes.reduce((sum, value) => sum + value, 0)).toBe(60);
    expect(tiles?.finance).toMatchObject({
      incomePaise: 5_000_000,
      expensePaise: 2_000_000,
      netPaise: 3_000_000,
      savingsRate: 60,
    });
    expect(tiles?.level).toMatchObject({ level: 2, rank: "E", totalXp: 100, xpCurrent: 100 });
    expect(tiles?.streaks.activeDays).toBe(2);
  });

  it("aggregates each section tab", async () => {
    const finance = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "finance" });
    expect(finance.finance?.tiles).toMatchObject({
      incomePaise: 5_000_000,
      expensePaise: 2_000_000,
      netPaise: 3_000_000,
      savingsRate: 60,
    });
    expect(finance.finance?.categories.totalPaise).toBe(2_000_000);
    expect(finance.finance?.cashflow.points.length).toBeGreaterThan(0);

    const habits = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "habits" });
    const tracker = habits.habits?.trackers.find((row) => row.name === "Analytics Tracker");
    expect(tracker).toMatchObject({ total: 15, activeDays: 2 });
    const streak = habits.habits?.streaks.find((row) => row.name === "Analytics Tracker");
    expect(streak).toMatchObject({ totalLabel: "15 pages" });

    const body = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "body" });
    expect(body.body?.weight).toMatchObject({ latest: 71, change: -1, target: null });

    const learning = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "learning" });
    expect(learning.learning).toMatchObject({ totalMinutes: 60, totalHours: 1, activeDays: 1 });

    const gym = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "gym" });
    expect(gym.gym?.tiles).toMatchObject({
      sessions: 2,
      durationMin: 50,
      xpEarned: 100,
      totalXp: 100,
      level: 2,
      rank: "E",
    });

    const mood = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "mood" });
    expect(mood.mood?.trend).toMatchObject({ avgMood: 3, avgEnergy: 3.5, entries: 2 });
    expect(mood.mood?.bestDay).toMatchObject({ date: "2026-12-10", mood: 4 });
    expect(mood.mood?.worstDay).toMatchObject({ date: "2026-12-11", mood: 2 });

    const goals = await analyticsMod.getAnalyticsData({ ...rangeParams, tab: "goals" });
    expect(goals.goals?.totals).toEqual({ active: 0, completed: 0, total: 0 });
  });
});
