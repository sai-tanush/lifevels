import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FinAccount, FinPocket } from "@/server/db/schema";
import {
  computeAccountBalances,
  computeNetWorth,
  holdingValue,
  validateTransferShape,
  type TransferInput,
} from "@/lib/ledger";

function account(id: string, opening = 0, extra: Partial<FinAccount> = {}): FinAccount {
  return {
    id,
    name: id,
    type: "savings",
    institution: null,
    last4: null,
    openingBalancePaise: opening,
    openingDate: "2027-01-01",
    color: "gray",
    note: null,
    archived: false,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...extra,
  };
}

function pocket(
  id: string,
  accountId: string,
  opening: number,
  ownership: "mine" | "others",
): FinPocket {
  return {
    id,
    accountId,
    name: id,
    ownership,
    openingPaise: opening,
    note: null,
    archived: false,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const emptyTransfer: TransferInput = {
  date: "2027-01-10",
  amountPaise: 100,
  fromAccountId: null,
  fromPocketId: null,
  fromHoldingId: null,
  toAccountId: null,
  toPocketId: null,
  toHoldingId: null,
  note: null,
};

describe("computeAccountBalances", () => {
  it("splits an account into pockets, unassigned money and what is mine", () => {
    const [row] = computeAccountBalances(
      [account("hdfc", 120_000_00)],
      [pocket("friends", "hdfc", 40_000_00, "others"), pocket("trip", "hdfc", 10_000_00, "mine")],
      [
        { accountId: "hdfc", pocketId: "friends", deltaPaise: -5_000_00 },
        { accountId: "hdfc", pocketId: null, deltaPaise: 2_000_00 },
      ],
    );
    expect(row.balancePaise).toBe(117_000_00);
    expect(row.pockets.map((p) => p.balancePaise)).toEqual([35_000_00, 10_000_00]);
    expect(row.unassignedPaise).toBe(72_000_00);
    expect(row.othersPaise).toBe(35_000_00);
    expect(row.minePaise).toBe(82_000_00);
    expect(row.liabilityPaise).toBe(0);
  });

  it("treats a negative balance as a liability", () => {
    const [card] = computeAccountBalances(
      [account("card", 0, { type: "credit_card" })],
      [],
      [{ accountId: "card", pocketId: null, deltaPaise: -8_000_00 }],
    );
    expect(card.liabilityPaise).toBe(8_000_00);
  });

  it("ignores a pocket flow tagged with another account's pocket", () => {
    const [a] = computeAccountBalances(
      [account("a", 100), account("b")],
      [pocket("pb", "b", 0, "mine")],
      [{ accountId: "a", pocketId: "pb", deltaPaise: 50 }],
    );
    expect(a.balancePaise).toBe(150);
    expect(a.unassignedPaise).toBe(150);
  });
});

describe("validateTransferShape", () => {
  const pockets = new Map([["p1", "a"]]);

  it("accepts account to account and pocket moves", () => {
    expect(() =>
      validateTransferShape({ ...emptyTransfer, fromAccountId: "a", toAccountId: "b" }, pockets),
    ).not.toThrow();
    expect(() =>
      validateTransferShape(
        { ...emptyTransfer, fromAccountId: "a", toAccountId: "a", toPocketId: "p1" },
        pockets,
      ),
    ).not.toThrow();
  });

  it("accepts money already invested before tracking (no source)", () => {
    expect(() =>
      validateTransferShape({ ...emptyTransfer, toHoldingId: "h" }, pockets),
    ).not.toThrow();
  });

  it("rejects zero, circular, missing destination and foreign pockets", () => {
    expect(() =>
      validateTransferShape(
        { ...emptyTransfer, amountPaise: 0, fromAccountId: "a", toAccountId: "b" },
        pockets,
      ),
    ).toThrow(/more than zero/);
    expect(() =>
      validateTransferShape({ ...emptyTransfer, fromAccountId: "a", toAccountId: "a" }, pockets),
    ).toThrow(/same/);
    expect(() => validateTransferShape({ ...emptyTransfer, fromAccountId: "a" }, pockets)).toThrow(
      /goes/,
    );
    expect(() =>
      validateTransferShape(
        { ...emptyTransfer, fromAccountId: "b", toAccountId: "a", fromPocketId: "p1" },
        pockets,
      ),
    ).toThrow(/different account/);
  });
});

describe("holdingValue", () => {
  const flows = [
    { date: "2027-01-05", deltaPaise: 5_000_00 },
    { date: "2027-02-05", deltaPaise: 5_000_00 },
    { date: "2027-03-05", deltaPaise: 5_000_00 },
  ];

  it("uses invested amount when never valued", () => {
    expect(holdingValue(flows, [], "2027-03-31")).toEqual({
      investedPaise: 15_000_00,
      valuePaise: 15_000_00,
      lastValuationDate: null,
    });
  });

  it("adds contributions made after the latest valuation", () => {
    const result = holdingValue(
      flows,
      [{ date: "2027-02-20", valuePaise: 11_000_00 }],
      "2027-03-31",
    );
    expect(result.investedPaise).toBe(15_000_00);
    expect(result.valuePaise).toBe(16_000_00);
  });

  it("counts same-day money recorded after the valuation", () => {
    const valuation = [{ date: "2027-03-05", valuePaise: 16_000_00, recordedAt: 100 }];
    const before = [...flows.slice(0, 2), { ...flows[2], recordedAt: 50 }];
    const after = [...flows.slice(0, 2), { ...flows[2], recordedAt: 150 }];
    expect(holdingValue(before, valuation, "2027-03-31").valuePaise).toBe(16_000_00);
    expect(holdingValue(after, valuation, "2027-03-31").valuePaise).toBe(21_000_00);
  });

  it("respects the as-of date", () => {
    const result = holdingValue(
      flows,
      [{ date: "2027-03-20", valuePaise: 16_500_00 }],
      "2027-02-10",
    );
    expect(result).toEqual({
      investedPaise: 10_000_00,
      valuePaise: 10_000_00,
      lastValuationDate: null,
    });
  });
});

describe("computeNetWorth", () => {
  it("excludes money held for others and subtracts card dues", () => {
    const result = computeNetWorth(
      "2027-03-31",
      [
        { balancePaise: 100_000_00, othersPaise: 30_000_00 },
        { balancePaise: -12_000_00, othersPaise: 0 },
      ],
      { valuePaise: 50_000_00, investedPaise: 45_000_00 },
    );
    expect(result.netWorthPaise).toBe(108_000_00);
    expect(result.liabilitiesPaise).toBe(12_000_00);
    expect(result.heldForOthersPaise).toBe(30_000_00);
  });
});

describe("ledger against a real database", () => {
  let tmpDir: string;
  let closeDb: () => void = () => {};
  let accounts: typeof import("@/server/services/accounts");
  let investments: typeof import("@/server/services/investments");
  let finance: typeof import("@/server/services/finance");
  let networth: typeof import("@/server/services/networth");
  let schema: typeof import("@/server/db/schema");
  let dbMod: typeof import("@/server/db/client");

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-ledger-test-"));
    process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
    (await import("@/server/db/migrate")).runMigrations();
    dbMod = await import("@/server/db/client");
    schema = await import("@/server/db/schema");
    accounts = await import("@/server/services/accounts");
    investments = await import("@/server/services/investments");
    finance = await import("@/server/services/finance");
    networth = await import("@/server/services/networth");
    closeDb = () => dbMod.sqlite.close();
  });

  afterAll(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("tracks balances, pockets, transfers, SIPs and net worth end to end", async () => {
    const base = {
      institution: null,
      color: "gray" as const,
      note: null,
      openingDate: "2027-01-01",
    };
    const hdfc = await accounts.createAccount({
      ...base,
      name: "HDFC",
      type: "savings",
      openingBalancePaise: 100_000_00,
    });
    const card = await accounts.createAccount({
      ...base,
      name: "Amex",
      type: "credit_card",
      openingBalancePaise: 0,
    });
    const friends = await accounts.createPocket({
      accountId: hdfc.id,
      name: "Friends group",
      ownership: "others",
      openingPaise: 20_000_00,
      note: null,
    });

    await finance.createTransaction({
      date: "2027-01-10",
      amountPaise: 3_000_00,
      type: "expense",
      categoryId: null,
      account: null,
      accountId: hdfc.id,
      pocketId: friends.id,
      note: "Group dinner",
    });
    await finance.createTransaction({
      date: "2027-01-12",
      amountPaise: 2_000_00,
      type: "expense",
      categoryId: null,
      account: null,
      accountId: card.id,
      note: "Shoes",
    });
    // Activity before the opening date is already in the opening balance.
    await finance.createTransaction({
      date: "2026-12-30",
      amountPaise: 9_999_00,
      type: "expense",
      categoryId: null,
      account: null,
      accountId: hdfc.id,
      note: "Old",
    });
    await accounts.createTransfer({
      ...emptyTransfer,
      date: "2027-01-20",
      amountPaise: 2_000_00,
      fromAccountId: hdfc.id,
      toAccountId: card.id,
      note: "Card bill",
    });

    const fund = await investments.createHolding({
      name: "Nifty 50 index",
      type: "mutual_fund",
      platform: "Groww",
      startDate: "2027-01-05",
      note: null,
    });
    await finance.createRecurring({
      name: "Nifty SIP",
      type: "expense",
      amountPaise: 5_000_00,
      categoryId: null,
      frequency: "monthly",
      dayOfMonth: 5,
      startDate: "2027-01-05",
      endDate: null,
      account: null,
      accountId: hdfc.id,
      holdingId: fund.id,
      note: null,
      active: true,
    });
    await finance.materializeRecurring("2027-02-10");
    await finance.materializeRecurring("2027-02-10");
    await investments.upsertValuation(fund.id, "2027-02-06", 10_400_00);

    const sipTx = await finance.listTransactions({ accountId: hdfc.id });
    // The SIP made transfers, not expenses.
    expect(sipTx.map((t) => t.note)).toEqual(["Group dinner", "Old"]);
    expect(sipTx[0].account).toBe("HDFC");

    const balances = await accounts.getAccountBalances({ asOf: "2027-02-10" });
    const h = balances.find((b) => b.account.id === hdfc.id)!;
    const c = balances.find((b) => b.account.id === card.id)!;
    expect(h.balancePaise).toBe(100_000_00 - 3_000_00 - 2_000_00 - 10_000_00);
    expect(h.othersPaise).toBe(17_000_00);
    expect(c.balancePaise).toBe(0);

    const portfolio = await investments.getPortfolio({ asOf: "2027-02-10" });
    expect(portfolio.investedPaise).toBe(10_000_00);
    expect(portfolio.valuePaise).toBe(10_400_00);

    const worth = await networth.getNetWorth("2027-02-10");
    expect(worth.netWorthPaise).toBe(85_000_00 - 17_000_00 + 10_400_00);

    const series = await networth.getNetWorthSeries(2, "2027-02-10");
    expect(series.map((p) => p.month)).toEqual(["2027-01", "2027-02"]);
    expect(series[0].investmentsPaise).toBe(5_000_00);

    // Renaming keeps the legacy label in sync; deleting keeps the transactions.
    await accounts.updateAccount(hdfc.id, {
      ...base,
      name: "HDFC Savings",
      type: "savings",
      openingBalancePaise: 100_000_00,
    });
    const [renamed] = await finance.listTransactions({ accountId: hdfc.id, limit: 1 });
    expect(renamed.account).toBe("HDFC Savings");

    await accounts.deleteAccount(card.id);
    const orphan = await dbMod.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.note, "Shoes"));
    expect(orphan[0].accountId).toBeNull();

    await investments.deleteHolding(fund.id);
    const [rule] = await finance.listRecurring();
    expect(rule.holdingId).toBeNull();
  });
});
