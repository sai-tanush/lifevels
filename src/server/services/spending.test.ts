import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let spendingMod: typeof import("./spending");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-spending-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  spendingMod = await import("./spending");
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

let seq = 0;

beforeEach(async () => {
  await dbMod.db.delete(schemaMod.transactions).run();
  await dbMod.db.delete(schemaMod.finTransfers).run();
  await dbMod.db.delete(schemaMod.budgets).run();
  await dbMod.db.delete(schemaMod.finAccounts).run();
  await dbMod.db.delete(schemaMod.finCategories).run();
  seq = 0;
});

async function makeAccount(name: string, openingDate = "2027-01-01") {
  const [row] = await dbMod.db
    .insert(schemaMod.finAccounts)
    .values({ name, openingDate })
    .returning();
  return row;
}

async function makeCategory(name: string, color: "orange" | "yellow" = "orange") {
  const [row] = await dbMod.db
    .insert(schemaMod.finCategories)
    .values({ name, type: "expense", color })
    .returning();
  return row;
}

async function addTx(options: {
  date: string;
  amountPaise: number;
  type?: "expense" | "income";
  categoryId?: string | null;
  accountId?: string | null;
  account?: string | null;
  note?: string | null;
}) {
  const [row] = await dbMod.db
    .insert(schemaMod.transactions)
    .values({
      date: options.date,
      amountPaise: options.amountPaise,
      type: options.type ?? "expense",
      categoryId: options.categoryId ?? null,
      accountId: options.accountId ?? null,
      account: options.account ?? null,
      note: options.note ?? null,
      createdAt: new Date(1_800_000_000_000 + seq++ * 1000),
    })
    .returning();
  return row;
}

async function addTransfer(options: {
  date: string;
  amountPaise: number;
  fromAccountId?: string | null;
  toAccountId?: string | null;
}) {
  const [row] = await dbMod.db
    .insert(schemaMod.finTransfers)
    .values({
      date: options.date,
      amountPaise: options.amountPaise,
      fromAccountId: options.fromAccountId ?? null,
      toAccountId: options.toAccountId ?? null,
    })
    .returning();
  return row;
}

describe("spendingChangePct and elapsedDaysForMonth", () => {
  it("returns null when there is no previous total", () => {
    expect(spendingMod.spendingChangePct(500, 0)).toBeNull();
    expect(spendingMod.spendingChangePct(0, 0)).toBeNull();
  });

  it("rounds percentage change to whole numbers", () => {
    expect(spendingMod.spendingChangePct(150, 100)).toBe(50);
    expect(spendingMod.spendingChangePct(50, 100)).toBe(-50);
    expect(spendingMod.spendingChangePct(200, 300)).toBe(-33);
  });

  it("uses month-to-date elapsed days for the current month", () => {
    expect(spendingMod.elapsedDaysForMonth("2027-02", "2027-02-10")).toBe(10);
    expect(spendingMod.elapsedDaysForMonth("2027-01", "2027-02-10")).toBe(31);
    expect(spendingMod.elapsedDaysForMonth("2028-02", "2028-03-05")).toBe(29);
    expect(spendingMod.elapsedDaysForMonth("2027-03", "2027-02-10")).toBe(0);
  });
});

describe("weekComparison and monthComparison", () => {
  it("compares the current week against the same elapsed days last week", () => {
    expect(spendingMod.weekComparison("2026-12-21", "2026-12-21")).toEqual({
      sameDays: true,
      previousStart: "2026-12-14",
      previousEnd: "2026-12-14",
    });
    expect(spendingMod.weekComparison("2026-12-21", "2026-12-24")).toEqual({
      sameDays: true,
      previousStart: "2026-12-14",
      previousEnd: "2026-12-17",
    });
  });

  it("compares past and future weeks over the full previous week", () => {
    expect(spendingMod.weekComparison("2026-12-14", "2026-12-24")).toEqual({
      sameDays: false,
      previousStart: "2026-12-07",
      previousEnd: "2026-12-13",
    });
    expect(spendingMod.weekComparison("2026-12-28", "2026-12-24")).toEqual({
      sameDays: false,
      previousStart: "2026-12-21",
      previousEnd: "2026-12-27",
    });
  });

  it("compares the current month against the same elapsed days last month", () => {
    expect(spendingMod.monthComparison("2026-12", "2026-12-21")).toEqual({
      sameDays: true,
      previousStart: "2026-11-01",
      previousEnd: "2026-11-21",
    });
  });

  it("clamps the same-days comparison to the previous month's length", () => {
    expect(spendingMod.monthComparison("2027-03", "2027-03-31")).toEqual({
      sameDays: true,
      previousStart: "2027-02-01",
      previousEnd: "2027-02-28",
    });
    expect(spendingMod.monthComparison("2028-03", "2028-03-31")).toEqual({
      sameDays: true,
      previousStart: "2028-02-01",
      previousEnd: "2028-02-29",
    });
  });

  it("compares past and future months over the full previous month", () => {
    expect(spendingMod.monthComparison("2027-02", "2027-03-05")).toEqual({
      sameDays: false,
      previousStart: "2027-01-01",
      previousEnd: "2027-01-31",
    });
    expect(spendingMod.monthComparison("2027-04", "2027-03-05")).toEqual({
      sameDays: false,
      previousStart: "2027-03-01",
      previousEnd: "2027-03-31",
    });
  });
});

describe("getSpendingDay", () => {
  it("totals the day's expenses with category and account names and fills the 30-day series", async () => {
    const hdfc = await makeAccount("HDFC");
    const cash = await makeAccount("Cash");
    const food = await makeCategory("Food");
    const travel = await makeCategory("Travel");
    const salary = await dbMod.db
      .insert(schemaMod.finCategories)
      .values({ name: "Salary", type: "income" })
      .returning();
    const salaryCategory = salary[0];

    await addTx({
      date: "2027-03-10",
      amountPaise: 45_000,
      categoryId: food.id,
      accountId: hdfc.id,
      note: "Lunch",
    });
    await addTx({
      date: "2027-03-10",
      amountPaise: 25_000,
      categoryId: travel.id,
      accountId: cash.id,
      note: "Cab",
    });
    await addTx({
      date: "2027-03-10",
      amountPaise: 99_000,
      type: "income",
      categoryId: salaryCategory.id,
      accountId: hdfc.id,
      note: "Bonus",
    });
    await addTransfer({
      date: "2027-03-10",
      amountPaise: 5_00_000,
      fromAccountId: hdfc.id,
      toAccountId: cash.id,
    });
    await addTx({
      date: "2027-03-09",
      amountPaise: 60_000,
      categoryId: food.id,
      accountId: hdfc.id,
      note: "Dinner",
    });
    await addTx({
      date: "2027-02-20",
      amountPaise: 10_000,
      categoryId: food.id,
      accountId: cash.id,
      note: "Snack",
    });

    const day = await spendingMod.getSpendingDay("2027-03-10", {});
    expect(day.totalPaise).toBe(70_000);
    expect(day.count).toBe(2);
    expect(day.previousDayTotalPaise).toBe(60_000);
    expect(day.transactions).toHaveLength(2);
    const lunch = day.transactions.find((tx) => tx.note === "Lunch");
    expect(lunch).toMatchObject({
      amountPaise: 45_000,
      categoryName: "Food",
      categoryColor: "orange",
      accountId: hdfc.id,
      accountName: "HDFC",
    });
    expect(day.transactions.some((tx) => tx.note === "Bonus")).toBe(false);
    expect(day.transactions.some((tx) => tx.note === "Cab" && tx.accountName === "Cash")).toBe(
      true,
    );

    expect(day.series).toHaveLength(30);
    expect(day.series[0].date).toBe("2027-02-09");
    expect(day.series[29].date).toBe("2027-03-10");
    expect(day.series[29].totalPaise).toBe(70_000);
    expect(day.series[10].date).toBe("2027-02-19");
    expect(day.series[10].totalPaise).toBe(0);
    expect(day.series[11].date).toBe("2027-02-20");
    expect(day.series[11].totalPaise).toBe(10_000);
  });

  it("filters by account, no account and category", async () => {
    const hdfc = await makeAccount("HDFC");
    const card = await makeAccount("Card");
    const food = await makeCategory("Food");
    const travel = await makeCategory("Travel");

    await addTx({
      date: "2027-03-10",
      amountPaise: 40_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    await addTx({
      date: "2027-03-10",
      amountPaise: 30_000,
      categoryId: travel.id,
      accountId: card.id,
    });
    await addTx({
      date: "2027-03-10",
      amountPaise: 12_000,
      categoryId: food.id,
      accountId: null,
      account: "Old wallet",
    });

    const hdfcDay = await spendingMod.getSpendingDay("2027-03-10", { accountId: hdfc.id });
    expect(hdfcDay.totalPaise).toBe(40_000);
    expect(hdfcDay.transactions).toHaveLength(1);

    const noneDay = await spendingMod.getSpendingDay("2027-03-10", { accountId: "none" });
    expect(noneDay.totalPaise).toBe(12_000);
    expect(noneDay.transactions[0]).toMatchObject({
      accountId: null,
      accountName: "Old wallet",
    });
    expect(await spendingMod.hasExpenseWithoutAccount()).toBe(true);

    const foodDay = await spendingMod.getSpendingDay("2027-03-10", { categoryId: food.id });
    expect(foodDay.totalPaise).toBe(52_000);

    const combined = await spendingMod.getSpendingDay("2027-03-10", {
      accountId: card.id,
      categoryId: food.id,
    });
    expect(combined.totalPaise).toBe(0);
    expect(combined.count).toBe(0);
  });

  it("reports no unassigned expenses when every expense is linked", async () => {
    const hdfc = await makeAccount("HDFC");
    await addTx({ date: "2027-03-10", amountPaise: 1_000, accountId: hdfc.id });
    expect(await spendingMod.hasExpenseWithoutAccount()).toBe(false);
  });
});

describe("getSpendingWeek", () => {
  it("aggregates an ISO Monday–Sunday week with categories, top five and last-week change", async () => {
    const hdfc = await makeAccount("HDFC");
    const food = await makeCategory("Food");
    const travel = await makeCategory("Travel");
    const bills = await makeCategory("Bills", "yellow");

    // Week of Mon 2027-03-08 .. Sun 2027-03-14.
    await addTx({
      date: "2027-03-08",
      amountPaise: 10_000,
      categoryId: food.id,
      accountId: hdfc.id,
      note: "Mon",
    });
    await addTx({
      date: "2027-03-10",
      amountPaise: 60_000,
      categoryId: travel.id,
      accountId: hdfc.id,
      note: "Wed big",
    });
    await addTx({
      date: "2027-03-14",
      amountPaise: 20_000,
      categoryId: food.id,
      accountId: hdfc.id,
      note: "Sun",
    });
    // Five extra expenses to test top-5 ordering.
    for (let i = 1; i <= 5; i += 1) {
      await addTx({
        date: "2027-03-12",
        amountPaise: 5_000 * i,
        categoryId: bills.id,
        accountId: hdfc.id,
        note: `Bill ${i}`,
      });
    }
    // Previous week expense.
    await addTx({
      date: "2027-03-07",
      amountPaise: 40_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    // Next week expense is excluded.
    await addTx({
      date: "2027-03-15",
      amountPaise: 99_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    // A transfer in the week never counts as spending.
    await addTransfer({
      date: "2027-03-09",
      amountPaise: 2_00_000,
      fromAccountId: hdfc.id,
    });

    const week = await spendingMod.getSpendingWeek("2027-03-10", {}, "2027-03-20");
    expect(week.weekStart).toBe("2027-03-08");
    expect(week.weekEnd).toBe("2027-03-14");
    expect(week.days.map((day) => day.date)).toEqual([
      "2027-03-08",
      "2027-03-09",
      "2027-03-10",
      "2027-03-11",
      "2027-03-12",
      "2027-03-13",
      "2027-03-14",
    ]);
    expect(week.days.map((day) => day.totalPaise)).toEqual([
      10_000, 0, 60_000, 0, 75_000, 0, 20_000,
    ]);
    const total = 10_000 + 60_000 + 20_000 + 75_000;
    expect(week.totalPaise).toBe(total);
    expect(week.previousWeekTotalPaise).toBe(40_000);
    expect(week.changePct).toBe(spendingMod.spendingChangePct(total, 40_000));
    expect(week.comparison).toEqual({
      sameDays: false,
      previousStart: "2027-03-01",
      previousEnd: "2027-03-07",
    });

    expect(week.categories.map((row) => row.name)).toEqual(["Bills", "Travel", "Food"]);
    expect(week.categories[0].total).toBe(75_000);
    expect(week.categories[2].total).toBe(30_000);

    expect(week.topExpenses).toHaveLength(5);
    expect(week.topExpenses.map((tx) => tx.note)).toEqual([
      "Wed big",
      "Bill 5",
      "Bill 4",
      "Sun",
      "Bill 3",
    ]);
    expect(week.topExpenses[0]).toMatchObject({
      categoryName: "Travel",
      accountName: "HDFC",
    });
  });

  it("returns a null change when last week had no spending", async () => {
    const hdfc = await makeAccount("HDFC");
    await addTx({ date: "2027-03-10", amountPaise: 15_000, accountId: hdfc.id });
    const week = await spendingMod.getSpendingWeek("2027-03-10", {}, "2027-03-20");
    expect(week.previousWeekTotalPaise).toBe(0);
    expect(week.changePct).toBeNull();
  });

  it("compares the current week against the same elapsed days last week", async () => {
    const hdfc = await makeAccount("HDFC");
    // Current week: Mon 2027-03-08 .. Wed 2027-03-10 (today).
    await addTx({ date: "2027-03-08", amountPaise: 10_000, accountId: hdfc.id });
    await addTx({ date: "2027-03-10", amountPaise: 60_000, accountId: hdfc.id });
    // Previous week: 40k on Mon 2027-03-01 counts, 30k on Thu 2027-03-04 is after Wednesday.
    await addTx({ date: "2027-03-01", amountPaise: 40_000, accountId: hdfc.id });
    await addTx({ date: "2027-03-04", amountPaise: 30_000, accountId: hdfc.id });

    const week = await spendingMod.getSpendingWeek("2027-03-10", {}, "2027-03-10");
    expect(week.totalPaise).toBe(70_000);
    expect(week.previousWeekTotalPaise).toBe(40_000);
    expect(week.changePct).toBe(75);
    expect(week.comparison).toEqual({
      sameDays: true,
      previousStart: "2027-03-01",
      previousEnd: "2027-03-03",
    });
  });

  it("keeps the full previous week for a past week", async () => {
    const hdfc = await makeAccount("HDFC");
    await addTx({ date: "2027-03-02", amountPaise: 20_000, accountId: hdfc.id });
    await addTx({ date: "2027-03-06", amountPaise: 30_000, accountId: hdfc.id });
    await addTx({ date: "2027-02-23", amountPaise: 50_000, accountId: hdfc.id });
    await addTx({ date: "2027-02-27", amountPaise: 25_000, accountId: hdfc.id });

    const week = await spendingMod.getSpendingWeek("2027-03-02", {}, "2027-03-10");
    expect(week.totalPaise).toBe(50_000);
    expect(week.previousWeekTotalPaise).toBe(75_000);
    expect(week.changePct).toBe(-33);
    expect(week.comparison).toEqual({
      sameDays: false,
      previousStart: "2027-02-22",
      previousEnd: "2027-02-28",
    });
  });
});

describe("getSpendingMonth", () => {
  it("builds daily and weekly totals, categories, average per day and budget used", async () => {
    const hdfc = await makeAccount("HDFC");
    const food = await makeCategory("Food");
    const travel = await makeCategory("Travel");
    await dbMod.db
      .insert(schemaMod.budgets)
      .values({ categoryId: food.id, month: "2027-02", limitPaise: 1_00_000 });

    // February 2027: 28 days, starts Monday 1 Feb. Weeks: 1–7, 8–14, 15–21, 22–28.
    await addTx({
      date: "2027-02-01",
      amountPaise: 10_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    await addTx({
      date: "2027-02-14",
      amountPaise: 20_000,
      categoryId: travel.id,
      accountId: hdfc.id,
    });
    await addTx({
      date: "2027-02-28",
      amountPaise: 30_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    // Previous month.
    await addTx({
      date: "2027-01-20",
      amountPaise: 20_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    // Another month is excluded.
    await addTx({
      date: "2027-03-01",
      amountPaise: 90_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });

    const month = await spendingMod.getSpendingMonth("2027-02", {}, "2027-03-05");
    expect(month.month).toBe("2027-02");
    expect(month.totalPaise).toBe(60_000);
    expect(month.count).toBe(3);
    expect(month.days).toHaveLength(28);
    expect(month.days[0]).toEqual({ date: "2027-02-01", totalPaise: 10_000 });
    expect(month.days[1]).toEqual({ date: "2027-02-02", totalPaise: 0 });
    expect(month.days[27]).toEqual({ date: "2027-02-28", totalPaise: 30_000 });

    expect(month.weeks).toHaveLength(4);
    expect(month.weeks[0]).toMatchObject({
      weekStart: "2027-02-01",
      start: "2027-02-01",
      end: "2027-02-07",
      totalPaise: 10_000,
    });
    expect(month.weeks[1]).toMatchObject({
      start: "2027-02-08",
      end: "2027-02-14",
      totalPaise: 20_000,
    });
    expect(month.weeks[3]).toMatchObject({
      start: "2027-02-22",
      end: "2027-02-28",
      totalPaise: 30_000,
    });

    expect(month.categories).toHaveLength(2);
    expect(month.categories[0]).toMatchObject({ name: "Food", total: 40_000 });
    expect(month.categories[1]).toMatchObject({ name: "Travel", total: 20_000 });

    expect(month.previousMonthTotalPaise).toBe(20_000);
    expect(month.changePct).toBe(200);
    expect(month.comparison).toEqual({
      sameDays: false,
      previousStart: "2027-01-01",
      previousEnd: "2027-01-31",
    });
    // Past month: full 28 days.
    expect(month.elapsedDays).toBe(28);
    expect(month.averagePerDayPaise).toBe(Math.round(60_000 / 28));
    expect(month.budget).toMatchObject({
      limitPaise: 1_00_000,
      spentPaise: 40_000,
      remainingPaise: 60_000,
    });
  });

  it("averages a current month over elapsed days and clamps partial weeks", async () => {
    const hdfc = await makeAccount("HDFC");
    const food = await makeCategory("Food");
    // April 2027 starts Thursday, so the first and last weeks are partial.
    await addTx({
      date: "2027-04-01",
      amountPaise: 8_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    await addTx({
      date: "2027-04-10",
      amountPaise: 12_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    await addTx({
      date: "2027-04-30",
      amountPaise: 20_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });

    const month = await spendingMod.getSpendingMonth("2027-04", {}, "2027-04-10");
    expect(month.totalPaise).toBe(40_000);
    expect(month.elapsedDays).toBe(10);
    expect(month.averagePerDayPaise).toBe(4_000);
    expect(month.weeks[0]).toMatchObject({
      weekStart: "2027-03-29",
      start: "2027-04-01",
      end: "2027-04-04",
      totalPaise: 8_000,
    });
    expect(month.weeks[month.weeks.length - 1]).toMatchObject({
      start: "2027-04-26",
      end: "2027-04-30",
      totalPaise: 20_000,
    });
    expect(month.previousMonthTotalPaise).toBe(0);
    expect(month.changePct).toBeNull();
    expect(month.comparison).toEqual({
      sameDays: true,
      previousStart: "2027-03-01",
      previousEnd: "2027-03-10",
    });
    expect(month.budget).toMatchObject({ limitPaise: 0, spentPaise: 0, remainingPaise: 0 });
  });

  it("compares the current month against the same elapsed days last month", async () => {
    const hdfc = await makeAccount("HDFC");
    await addTx({ date: "2027-04-01", amountPaise: 8_000, accountId: hdfc.id });
    await addTx({ date: "2027-04-10", amountPaise: 12_000, accountId: hdfc.id });
    // Previous month: 30k on 5 Mar is within the first ten days; 70k on 20 Mar is not.
    await addTx({ date: "2027-03-05", amountPaise: 30_000, accountId: hdfc.id });
    await addTx({ date: "2027-03-20", amountPaise: 70_000, accountId: hdfc.id });

    const month = await spendingMod.getSpendingMonth("2027-04", {}, "2027-04-10");
    expect(month.totalPaise).toBe(20_000);
    expect(month.previousMonthTotalPaise).toBe(30_000);
    expect(month.changePct).toBe(-33);
    expect(month.comparison).toEqual({
      sameDays: true,
      previousStart: "2027-03-01",
      previousEnd: "2027-03-10",
    });
  });

  it("keeps the full previous month for a past month", async () => {
    const hdfc = await makeAccount("HDFC");
    await addTx({ date: "2027-02-05", amountPaise: 10_000, accountId: hdfc.id });
    await addTx({ date: "2027-01-03", amountPaise: 20_000, accountId: hdfc.id });
    await addTx({ date: "2027-01-25", amountPaise: 10_000, accountId: hdfc.id });

    const month = await spendingMod.getSpendingMonth("2027-02", {}, "2027-03-05");
    expect(month.totalPaise).toBe(10_000);
    expect(month.previousMonthTotalPaise).toBe(30_000);
    expect(month.changePct).toBe(-67);
    expect(month.comparison.sameDays).toBe(false);
  });

  it("respects account and category filters", async () => {
    const hdfc = await makeAccount("HDFC");
    const cash = await makeAccount("Cash");
    const food = await makeCategory("Food");
    const travel = await makeCategory("Travel");
    await addTx({
      date: "2027-02-02",
      amountPaise: 10_000,
      categoryId: food.id,
      accountId: hdfc.id,
    });
    await addTx({
      date: "2027-02-03",
      amountPaise: 20_000,
      categoryId: travel.id,
      accountId: cash.id,
    });
    await addTx({ date: "2027-02-04", amountPaise: 5_000, accountId: null });

    const cashMonth = await spendingMod.getSpendingMonth(
      "2027-02",
      { accountId: cash.id },
      "2027-03-01",
    );
    expect(cashMonth.totalPaise).toBe(20_000);
    expect(cashMonth.categories.map((row) => row.name)).toEqual(["Travel"]);

    const noneMonth = await spendingMod.getSpendingMonth(
      "2027-02",
      { accountId: "none" },
      "2027-03-01",
    );
    expect(noneMonth.totalPaise).toBe(5_000);

    const travelMonth = await spendingMod.getSpendingMonth(
      "2027-02",
      { categoryId: travel.id },
      "2027-03-01",
    );
    expect(travelMonth.totalPaise).toBe(20_000);
  });
});
