import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let accountsMod: typeof import("@/server/services/accounts");
let investmentsMod: typeof import("@/server/services/investments");
let financeMod: typeof import("@/server/services/finance");
let insightsMod: typeof import("./finance-insights");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-insights-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  (await import("@/server/db/migrate")).runMigrations();
  dbMod = await import("@/server/db/client");
  accountsMod = await import("@/server/services/accounts");
  investmentsMod = await import("@/server/services/investments");
  financeMod = await import("@/server/services/finance");
  insightsMod = await import("./finance-insights");
  closeDb = () => dbMod.sqlite.close();
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("monthKeysInPeriod", () => {
  it("lists each month in a range and caps at ten years", () => {
    expect(insightsMod.monthKeysInPeriod({ start: "2027-01-15", end: "2027-03-02" })).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
    expect(insightsMod.monthKeysInPeriod({ start: "2027-03-10", end: "2027-01-01" })).toEqual([]);
    expect(insightsMod.monthKeysInPeriod({ start: "2020-01-01", end: "2040-12-31" })).toHaveLength(
      121,
    );
  });
});

describe("getFinanceInsights", () => {
  it("builds monthly net worth and investment trends plus spending by account", async () => {
    const hdfc = await accountsMod.createAccount({
      name: "Insights HDFC",
      type: "savings",
      institution: null,
      openingBalancePaise: 10_000_00,
      openingDate: "2027-01-01",
      color: "blue",
      note: null,
    });
    const card = await accountsMod.createAccount({
      name: "Insights Card",
      type: "credit_card",
      institution: null,
      openingBalancePaise: 0,
      openingDate: "2027-01-01",
      color: "red",
      note: null,
    });
    const holding = await investmentsMod.createHolding({
      name: "Insights Index",
      type: "mutual_fund",
      platform: null,
      startDate: "2027-01-10",
      note: null,
    });

    await financeMod.createTransaction({
      date: "2027-01-05",
      amountPaise: 1_200_00,
      type: "expense",
      categoryId: null,
      account: null,
      accountId: hdfc.id,
      note: "Groceries",
    });
    await financeMod.createTransaction({
      date: "2027-02-09",
      amountPaise: 300_00,
      type: "expense",
      categoryId: null,
      account: null,
      accountId: card.id,
      note: "Shoes",
    });
    await financeMod.createTransaction({
      date: "2027-02-12",
      amountPaise: 80_00,
      type: "expense",
      categoryId: null,
      account: null,
      accountId: null,
      note: "Cash chai",
    });
    await accountsMod.createTransfer({
      date: "2027-01-10",
      amountPaise: 2_000_00,
      fromAccountId: hdfc.id,
      fromPocketId: null,
      fromHoldingId: null,
      toAccountId: null,
      toPocketId: null,
      toHoldingId: holding.id,
      note: null,
    });
    await investmentsMod.upsertValuation(holding.id, "2027-02-20", 2_300_00);

    const insights = await insightsMod.getFinanceInsights({
      start: "2027-01-01",
      end: "2027-03-31",
      today: "2027-02-25",
    });

    expect(insights.netWorthTrend.map((point) => point.month)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
    expect(insights.netWorthTrend[0]).toMatchObject({
      asOf: "2027-01-31",
      inAccountsPaise: 6_800_00,
      investmentsPaise: 2_000_00,
      liabilitiesPaise: 0,
      netWorthPaise: 8_800_00,
    });
    expect(insights.netWorthTrend[1]).toMatchObject({
      asOf: "2027-02-25",
      inAccountsPaise: 6_800_00,
      investmentsPaise: 2_300_00,
      liabilitiesPaise: 300_00,
      netWorthPaise: 8_800_00,
    });
    expect(insights.netWorthTrend[2].asOf).toBe("2027-02-25");

    expect(insights.investmentTrend[1]).toMatchObject({
      month: "2027-02",
      investedPaise: 2_000_00,
      valuePaise: 2_300_00,
    });

    expect(insights.spendingByAccount).toEqual([
      { accountId: hdfc.id, name: "Insights HDFC", totalPaise: 1_200_00, count: 1 },
      { accountId: card.id, name: "Insights Card", totalPaise: 300_00, count: 1 },
      { accountId: null, name: "No account", totalPaise: 80_00, count: 1 },
    ]);
    expect(insights.totalSpendingPaise).toBe(1_580_00);
  });
});
