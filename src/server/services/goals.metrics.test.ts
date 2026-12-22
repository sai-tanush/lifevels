import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let goalsMod: typeof import("./goals");

let trackerId = "";
let savingsGoalId = "";

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-goals-metrics-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  goalsMod = await import("./goals");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };

  await dbMod.db.insert(schemaMod.exercises).values({
    name: "Test Push-ups",
    muscleGroup: "chest",
    stat: "STR",
  });
  await dbMod.db.insert(schemaMod.workouts).values([
    { date: "2026-12-01", type: "strength", durationMin: 30 },
    { date: "2026-12-15", type: "strength", durationMin: 45 },
    { date: "2027-01-01", type: "strength", durationMin: 20 },
  ]);
  await dbMod.db.insert(schemaMod.xpEvents).values([
    {
      ts: new Date("2026-12-05T10:00:00+05:30"),
      module: "gym",
      sourceId: "metrics-level-1",
      reason: "seed",
      xp: 100,
    },
    {
      ts: new Date("2027-01-05T10:00:00+05:30"),
      module: "gym",
      sourceId: "metrics-level-2",
      reason: "seed",
      xp: 1000,
    },
  ]);

  const [goal] = await dbMod.db
    .insert(schemaMod.savingsGoals)
    .values({ name: "Metrics Savings", targetPaise: 10_000_000, deadline: null })
    .returning();
  savingsGoalId = goal.id;
  await dbMod.db.insert(schemaMod.savingsEntries).values([
    { goalId: savingsGoalId, date: "2026-11-20", amountPaise: 1_000_00 },
    { goalId: savingsGoalId, date: "2026-12-10", amountPaise: 2_000_50 },
    { goalId: savingsGoalId, date: "2027-01-05", amountPaise: 5_000_00 },
  ]);

  await dbMod.db.insert(schemaMod.finCategories).values({
    name: "Metrics Category",
    type: "expense",
  });
  const [category] = await dbMod.db.select().from(schemaMod.finCategories).limit(1);
  await dbMod.db.insert(schemaMod.transactions).values([
    { date: "2026-11-15", amountPaise: 10_000, type: "expense", categoryId: category.id },
    { date: "2026-12-02", amountPaise: 1_000_50, type: "expense", categoryId: category.id },
    { date: "2026-12-03", amountPaise: 50_000, type: "income", categoryId: null },
    { date: "2027-01-02", amountPaise: 99_000, type: "expense", categoryId: category.id },
  ]);

  const [field] = await dbMod.db
    .insert(schemaMod.learningFields)
    .values({ name: "Metrics Field" })
    .returning();
  await dbMod.db.insert(schemaMod.learningSessions).values([
    { fieldId: field.id, date: "2026-11-30", minutes: 30 },
    { fieldId: field.id, date: "2026-12-03", minutes: 90 },
    { fieldId: field.id, date: "2026-12-10", minutes: 30 },
    { fieldId: field.id, date: "2027-01-04", minutes: 300 },
  ]);

  await dbMod.db.insert(schemaMod.bodyMetrics).values([
    { date: "2026-12-01", weight: 72 },
    { date: "2026-12-10", weight: 71 },
    { date: "2027-01-04", weight: 70 },
  ]);

  const [tracker] = await dbMod.db
    .insert(schemaMod.trackers)
    .values({ name: "Metrics Tracker", kind: "count", unit: "pages", targetValue: 10 })
    .returning();
  trackerId = tracker.id;
  await dbMod.db.insert(schemaMod.trackerLogs).values([
    { trackerId, date: "2026-12-01", value: 5 },
    { trackerId, date: "2026-12-05", value: 10 },
    { trackerId, date: "2027-01-02", value: 7 },
  ]);
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const period = { start: "2026-12-01", end: "2026-12-31" };

describe("metric resolvers with a seeded database", () => {
  it("resolves each static metric source", async () => {
    const goal = {} as import("@/server/db/schema").Goal;
    const ctx = { goal, period };

    expect(await goalsMod.resolveMetricValue("gym.sessions.count", ctx)).toBe(2);
    expect(
      await goalsMod.resolveMetricValue("gym.sessions.count", {
        ...ctx,
        asOf: "2026-12-10",
      }),
    ).toBe(1);

    expect(await goalsMod.resolveMetricValue("gym.level", ctx)).toBe(2);
    expect(
      await goalsMod.resolveMetricValue("gym.level", {
        ...ctx,
        asOf: "2026-11-30",
      }),
    ).toBe(1);

    // ₹3,000.50 saved cumulatively up to Dec 31 (₹1,000.00 + ₹2,000.50), rounded to rupees.
    expect(await goalsMod.resolveMetricValue("finance.savings.total", ctx)).toBe(3001);
    expect(
      await goalsMod.resolveMetricValue("finance.savings.total", {
        ...ctx,
        asOf: "2026-11-30",
      }),
    ).toBe(1000);

    // ₹1,000.50 spent in December; income and January are excluded.
    expect(await goalsMod.resolveMetricValue("finance.expense.month", ctx)).toBe(1001);

    // 120 minutes in December => 2 hours.
    expect(await goalsMod.resolveMetricValue("learning.hours.sum", ctx)).toBe(2);
    expect(
      await goalsMod.resolveMetricValue("learning.hours.sum", {
        ...ctx,
        asOf: "2026-12-05",
      }),
    ).toBe(1.5);

    expect(await goalsMod.resolveMetricValue("body.weight.latest", ctx)).toBe(71);
    expect(
      await goalsMod.resolveMetricValue("body.weight.latest", {
        ...ctx,
        asOf: "2026-12-05",
      }),
    ).toBe(72);
  });

  it("resolves tracker sum and count sources", async () => {
    const goal = {} as import("@/server/db/schema").Goal;
    const ctx = { goal, period };
    expect(await goalsMod.resolveMetricValue(`tracker.${trackerId}.sum`, ctx)).toBe(15);
    expect(await goalsMod.resolveMetricValue(`tracker.${trackerId}.count`, ctx)).toBe(2);
    expect(
      await goalsMod.resolveMetricValue(`tracker.${trackerId}.sum`, {
        ...ctx,
        asOf: "2026-12-01",
      }),
    ).toBe(5);
    expect(
      await goalsMod.resolveMetricValue(`tracker.${trackerId}.count`, {
        ...ctx,
        asOf: "2026-12-01",
      }),
    ).toBe(1);
  });

  it("clamps effective end to the period start when asOf is earlier", async () => {
    const goal = {} as import("@/server/db/schema").Goal;
    expect(
      await goalsMod.resolveMetricValue("gym.sessions.count", {
        goal,
        period,
        asOf: "2026-11-01",
      }),
    ).toBe(1);
  });

  it("returns null for unknown sources and null resolvers", async () => {
    expect(goalsMod.resolveMetricResolver("unknown.source")).toBeNull();
    expect(
      await goalsMod.resolveMetricValue("unknown.source", {
        goal: {} as import("@/server/db/schema").Goal,
        period,
      }),
    ).toBeNull();
  });

  it("flags a deleted tracker metric source as missing while computing zero progress", async () => {
    const [doomed] = await dbMod.db
      .insert(schemaMod.trackers)
      .values({ name: "Doomed Metric Tracker", kind: "count", unit: "pages", targetValue: 10 })
      .returning();
    await dbMod.db
      .insert(schemaMod.trackerLogs)
      .values([{ trackerId: doomed.id, date: "2026-12-02", value: 4 }]);
    const [goal] = await dbMod.db
      .insert(schemaMod.goals)
      .values({
        title: "Doomed tracker goal",
        level: "month",
        periodStart: "2026-12-01",
        periodEnd: "2026-12-31",
        targetValue: 100,
        unit: "pages",
        metricSource: `tracker.${doomed.id}.sum`,
      })
      .returning();

    const before = await goalsMod.computeProgressMap([goal], []);
    expect(before.get(goal.id)?.sourceMissing).toBe(false);
    expect(before.get(goal.id)?.pct).toBe(4);

    await dbMod.db.delete(schemaMod.trackers).where(eq(schemaMod.trackers.id, doomed.id));

    const resolution = await goalsMod.resolveMetric(`tracker.${doomed.id}.sum`, {
      goal,
      period: { start: goal.periodStart, end: goal.periodEnd },
    });
    expect(resolution).toEqual({ value: null, missing: true });

    const after = await goalsMod.computeProgressMap([goal], []);
    expect(after.get(goal.id)).toMatchObject({
      pct: 0,
      value: null,
      target: 100,
      source: "metric",
      sourceMissing: true,
    });

    const unknown = await goalsMod.resolveMetric("unknown.source", {
      goal,
      period: { start: goal.periodStart, end: goal.periodEnd },
    });
    expect(unknown).toEqual({ value: null, missing: true });
  });

  it("labels metric sources and builds tracker options", () => {
    expect(goalsMod.metricSourceLabel("gym.sessions.count")).toBe("Gym sessions");
    expect(
      goalsMod.metricSourceLabel(`tracker.${trackerId}.sum`, [
        { id: trackerId, name: "Reading", unit: "pages" },
      ]),
    ).toBe("Reading (pages)");
    expect(
      goalsMod.metricSourceLabel(`tracker.${trackerId}.count`, [
        { id: trackerId, name: "Reading", unit: "pages" },
      ]),
    ).toBe("Reading (days logged)");
    expect(goalsMod.metricSourceLabel("tracker.missing.sum", [])).toBe("Tracker total");
    expect(goalsMod.metricSourceLabel(null)).toBeNull();

    const options = goalsMod.trackerMetricSources([{ id: "abc", name: "Reading", unit: "pages" }]);
    expect(options).toEqual([
      {
        value: "tracker.abc.sum",
        label: "Reading (pages)",
        preview: "reading",
        group: "tracker",
        targetUnit: "pages",
      },
      {
        value: "tracker.abc.count",
        label: "Reading (days logged)",
        preview: "reading days logged",
        group: "tracker",
        targetUnit: "days",
      },
    ]);
  });
});
