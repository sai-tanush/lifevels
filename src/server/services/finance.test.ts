import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let financeMod: typeof import("./finance");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-finance-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  financeMod = await import("./finance");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function makeCategory(name: string, type: "expense" | "income" = "expense") {
  const [row] = await dbMod.db.insert(schemaMod.finCategories).values({ name, type }).returning();
  return row;
}

async function insertExpense(date: string, amountPaise: number, categoryId: string | null) {
  const [row] = await dbMod.db
    .insert(schemaMod.transactions)
    .values({ date, amountPaise, type: "expense", categoryId })
    .returning();
  return row;
}

describe("finance recurring rules and materialization", () => {
  it("clamps monthly day 31 into February and April", () => {
    const rule = {
      frequency: "monthly" as const,
      dayOfMonth: 31,
      startDate: "2027-01-01",
      endDate: null,
    };
    expect(financeMod.recurringOccurrences(rule, "2027-04-30")).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
    expect(financeMod.recurringOccurrences(rule, "2028-04-30")).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
      "2027-06-30",
      "2027-07-31",
      "2027-08-31",
      "2027-09-30",
      "2027-10-31",
      "2027-11-30",
      "2027-12-31",
      "2028-01-31",
      "2028-02-29",
      "2028-03-31",
      "2028-04-30",
    ]);
    // End date caps occurrences and start date skips earlier candidates.
    expect(
      financeMod.recurringOccurrences(
        { ...rule, startDate: "2027-02-01", endDate: "2027-03-15" },
        "2027-05-31",
      ),
    ).toEqual(["2027-02-28"]);
  });

  it("handles yearly recurrence anchored on leap day", () => {
    expect(
      financeMod.recurringOccurrences(
        { frequency: "yearly", dayOfMonth: null, startDate: "2028-02-29", endDate: null },
        "2032-12-31",
      ),
    ).toEqual(["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
  });

  it("materializeRecurring is idempotent and records lastRunDate", async () => {
    const [rule] = await dbMod.db
      .insert(schemaMod.recurringTransactions)
      .values({
        name: "Month End Rent",
        type: "expense",
        amountPaise: 9900,
        frequency: "monthly",
        dayOfMonth: 31,
        startDate: "2027-01-01",
        active: true,
        note: "Rent",
      })
      .returning();

    const first = await financeMod.materializeRecurring("2027-04-30");
    expect(first.created).toBe(4);
    expect(first.dates).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);

    const second = await financeMod.materializeRecurring("2027-04-30");
    expect(second).toEqual({ created: 0, dates: [] });

    const rows = await dbMod.db
      .select()
      .from(schemaMod.transactions)
      .where(eq(schemaMod.transactions.recurringId, rule.id));
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.date).sort()).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
    expect(rows.every((row) => row.amountPaise === 9900 && row.type === "expense")).toBe(true);

    const [updatedRule] = await dbMod.db
      .select()
      .from(schemaMod.recurringTransactions)
      .where(eq(schemaMod.recurringTransactions.id, rule.id));
    expect(updatedRule.lastRunDate).toBe("2027-04-30");

    // Calling again with a later date only materializes the new occurrence.
    const third = await financeMod.materializeRecurring("2027-05-31");
    expect(third).toEqual({ created: 1, dates: ["2027-05-31"] });
  });
});

describe("budget status boundaries", () => {
  it("treats 80% and exactly 100% as warning, only above 100% as over", () => {
    expect(financeMod.budgetStatus(0)).toBe("ok");
    expect(financeMod.budgetStatus(79.9)).toBe("ok");
    expect(financeMod.budgetStatus(80)).toBe("warning");
    expect(financeMod.budgetStatus(99.99)).toBe("warning");
    expect(financeMod.budgetStatus(100)).toBe("warning");
    expect(financeMod.budgetStatus(100.01)).toBe("over");
  });

  it("computes pct and status exactly at 80% and 100% spent", async () => {
    const month = "2026-12";
    const at80 = await makeCategory("Budget 80");
    const at100 = await makeCategory("Budget 100");
    const over = await makeCategory("Budget Over");

    await financeMod.upsertBudget(at80.id, month, 10_000);
    await financeMod.upsertBudget(at100.id, month, 10_000);
    await financeMod.upsertBudget(over.id, month, 10_000);

    await insertExpense("2026-12-05", 8_000, at80.id);
    await insertExpense("2026-12-05", 10_000, at100.id);
    await insertExpense("2026-12-05", 10_001, over.id);

    const rows = await financeMod.getBudgetVsActual(month);
    const row80 = rows.find((row) => row.categoryId === at80.id);
    const row100 = rows.find((row) => row.categoryId === at100.id);
    const rowOver = rows.find((row) => row.categoryId === over.id);

    expect(row80).toMatchObject({
      spentPaise: 8_000,
      limitPaise: 10_000,
      pct: 80,
      status: "warning",
    });
    expect(row100).toMatchObject({
      spentPaise: 10_000,
      limitPaise: 10_000,
      pct: 100,
      status: "warning",
    });
    expect(rowOver).toMatchObject({
      spentPaise: 10_001,
      limitPaise: 10_000,
      pct: 100,
      status: "over",
    });
  });
});

describe("budget XP", () => {
  it("awards once for a finished month kept within budget", async () => {
    const category = await makeCategory("Budget XP Kept");
    await financeMod.upsertBudget(category.id, "2020-01", 100_000);
    await insertExpense("2020-01-10", 50_000, category.id);

    const first = await financeMod.checkMonthBudgetXP("2020-01");
    expect(first).toMatchObject({
      awarded: true,
      underBudget: true,
      month: "2020-01",
    });
    expect(first.xp).toBeGreaterThan(0);

    const second = await financeMod.checkMonthBudgetXP("2020-01");
    expect(second).toMatchObject({ awarded: false, underBudget: true, xp: 0 });

    const events = await dbMod.db
      .select()
      .from(schemaMod.xpEvents)
      .where(eq(schemaMod.xpEvents.module, "finance"))
      .then((rows) => rows.filter((row) => row.sourceId === "2020-01"));
    expect(events).toHaveLength(1);
  });

  it("uses the ₹200 budget-kept XP rule value", async () => {
    const category = await makeCategory("Budget XP Rule");
    await financeMod.upsertBudget(category.id, "2020-03", 100_000);
    await insertExpense("2020-03-10", 10_000, category.id);

    const result = await financeMod.checkMonthBudgetXP("2020-03");
    expect(result).toMatchObject({ awarded: true, underBudget: true, month: "2020-03" });
    expect(result.xp).toBe(200);
  });

  it("does not award when the month is over budget or still in progress", async () => {
    const category = await makeCategory("Budget XP Over");
    await financeMod.upsertBudget(category.id, "2020-02", 10_000);
    await insertExpense("2020-02-10", 20_000, category.id);
    const overResult = await financeMod.checkMonthBudgetXP("2020-02");
    expect(overResult).toMatchObject({
      awarded: false,
      underBudget: false,
      xp: 0,
      month: "2020-02",
    });

    // A month that has not ended yet is ignored.
    const current = await financeMod.checkMonthBudgetXP("2999-01");
    expect(current.awarded).toBe(false);
  });
});

describe("savings goals with deadlines", () => {
  it("treats a past deadline as due now and handles completion", async () => {
    const [goal] = await dbMod.db
      .insert(schemaMod.savingsGoals)
      .values({ name: "Past Deadline Goal", targetPaise: 100_000, deadline: "2020-01-15" })
      .returning();

    await financeMod.addSavingsEntry(goal.id, "2020-12-01", 25_000, "first");
    let progress = await financeMod.getSavingsGoalsWithProgress("2020-12-20");
    let item = progress.find((entry) => entry.goal.id === goal.id);
    expect(item).toMatchObject({
      savedPaise: 25_000,
      remainingPaise: 75_000,
      pct: 25,
      requiredMonthlyPaise: 75_000,
      entryCount: 1,
    });

    await financeMod.addSavingsEntry(goal.id, "2020-12-10", 75_000, "rest");
    progress = await financeMod.getSavingsGoalsWithProgress("2020-12-20");
    item = progress.find((entry) => entry.goal.id === goal.id);
    expect(item).toMatchObject({
      savedPaise: 100_000,
      remainingPaise: 0,
      pct: 100,
      requiredMonthlyPaise: 0,
      projectedDate: "2020-12-20",
    });
  });

  it("leaves the monthly requirement null without a deadline", async () => {
    const [goal] = await dbMod.db
      .insert(schemaMod.savingsGoals)
      .values({ name: "No Deadline Goal", targetPaise: 50_000, deadline: null })
      .returning();
    const progress = await financeMod.getSavingsGoalsWithProgress("2020-12-20");
    const item = progress.find((entry) => entry.goal.id === goal.id);
    expect(item?.requiredMonthlyPaise).toBeNull();
    expect(item?.projectedDate).toBeNull();
  });
});

describe("analytics aggregation helpers", () => {
  it("aggregates monthly totals, summaries, categories and savings curve", async () => {
    const category = await makeCategory("Analytics Category");
    const [incomeCategory] = await dbMod.db
      .insert(schemaMod.finCategories)
      .values({ name: "Analytics Income", type: "income" })
      .returning();
    await dbMod.db.insert(schemaMod.transactions).values([
      { date: "2026-03-10", amountPaise: 100_000, type: "income", categoryId: incomeCategory.id },
      { date: "2026-03-12", amountPaise: 40_000, type: "expense", categoryId: category.id },
      { date: "2026-04-02", amountPaise: 5_000, type: "expense", categoryId: category.id },
    ]);

    const summary = await financeMod.getMonthSummary("2026-03");
    expect(summary).toMatchObject({
      month: "2026-03",
      income: 100_000,
      expense: 40_000,
      net: 60_000,
      txCount: 2,
      savingsRate: 60,
    });

    const monthly = await financeMod.getMonthlyTotals({
      start: "2026-02-01",
      end: "2026-04-30",
    });
    expect(monthly).toEqual([
      { month: "2026-02", income: 0, expense: 0, net: 0 },
      { month: "2026-03", income: 100_000, expense: 40_000, net: 60_000 },
      { month: "2026-04", income: 0, expense: 5_000, net: -5_000 },
    ]);

    const breakdown = await financeMod.getCategoryBreakdown(
      { start: "2026-03-01", end: "2026-03-31" },
      "expense",
    );
    const row = breakdown.find((entry) => entry.categoryId === category.id);
    expect(row).toMatchObject({ name: "Analytics Category", total: 40_000 });

    // Earlier savings-goal cases share this DB; clear them so the curve is isolated.
    await dbMod.db.delete(schemaMod.savingsEntries);
    await dbMod.db.delete(schemaMod.savingsGoals);
    const [goal] = await dbMod.db
      .insert(schemaMod.savingsGoals)
      .values({ name: "Curve Goal", targetPaise: 1_000_000, deadline: null })
      .returning();
    await financeMod.addSavingsEntry(goal.id, "2026-01-15", 1_000, null);
    await financeMod.addSavingsEntry(goal.id, "2026-03-20", 2_500, null);
    const curve = await financeMod.getSavingsCurve({ start: "2026-02-01", end: "2026-04-30" });
    expect(curve).toEqual([
      { month: "2026-02", contributedPaise: 0, totalPaise: 1_000 },
      { month: "2026-03", contributedPaise: 2_500, totalPaise: 3_500 },
      { month: "2026-04", contributedPaise: 0, totalPaise: 3_500 },
    ]);
  });
});
