import { describe, expect, it } from "vitest";
import {
  accountBalanceLabel,
  groupAccounts,
  pocketBarLabel,
  pocketBarSegments,
  pocketOwnerLabel,
  summarizeAccountBalances,
} from "./account-utils";

describe("summarizeAccountBalances", () => {
  it("totals positives, others money, dues and yours", () => {
    const totals = summarizeAccountBalances([
      { balancePaise: 10_000_00, othersPaise: 3_000_00, liabilityPaise: 0 },
      { balancePaise: 0, othersPaise: 0, liabilityPaise: 0 },
      { balancePaise: -5_000_00, othersPaise: 0, liabilityPaise: 5_000_00 },
    ]);
    expect(totals).toEqual({
      inAccountsPaise: 10_000_00,
      heldForOthersPaise: 3_000_00,
      cardDuesPaise: 5_000_00,
      yoursPaise: 2_000_00,
    });
  });

  it("does not count negative balances as money in accounts", () => {
    const totals = summarizeAccountBalances([
      { balancePaise: -1_000_00, othersPaise: 0, liabilityPaise: 1_000_00 },
    ]);
    expect(totals.inAccountsPaise).toBe(0);
    expect(totals.yoursPaise).toBe(-1_000_00);
  });
});

describe("groupAccounts", () => {
  it("puts banks first and omits empty groups", () => {
    const groups = groupAccounts([
      { type: "wallet" as const, name: "Paytm" },
      { type: "credit_card" as const, name: "Amex" },
      { type: "savings" as const, name: "HDFC" },
      { type: "current" as const, name: "Biz" },
    ]);
    expect(groups.map((group) => group.key)).toEqual(["bank", "card", "wallet"]);
    expect(groups[0].accounts.map((account) => account.name)).toEqual(["HDFC", "Biz"]);
  });
});

describe("accountBalanceLabel", () => {
  it("shows negative balances as due", () => {
    expect(accountBalanceLabel(-500_000)).toBe("₹5,000 due");
    expect(accountBalanceLabel(500_000)).toBe("₹5,000");
  });
});

describe("pocket bars", () => {
  const row = {
    pockets: [
      {
        pocket: { id: "p1", name: "Friends group", ownership: "others" as const },
        balancePaise: 30_000_00,
      },
      {
        pocket: { id: "p2", name: "Trip", ownership: "mine" as const },
        balancePaise: 10_000_00,
      },
    ],
    unassignedPaise: 60_000_00,
  };

  it("includes positive pockets and unassigned money", () => {
    const segments = pocketBarSegments(row);
    expect(segments.map((segment) => segment.label)).toEqual([
      "Friends group",
      "Trip",
      "Unassigned",
    ]);
    expect(segments.map((segment) => segment.paise)).toEqual([30_000_00, 10_000_00, 60_000_00]);
    expect(pocketBarLabel(row)).toContain("Unassigned ₹60,000");
  });

  it("drops negative parts and empty unassigned", () => {
    const segments = pocketBarSegments({
      pockets: [
        {
          pocket: { id: "p1", name: "Negative", ownership: "mine" as const },
          balancePaise: -100,
        },
      ],
      unassignedPaise: 500,
    });
    expect(segments.map((segment) => segment.label)).toEqual(["Unassigned"]);
  });
});

describe("pocketOwnerLabel", () => {
  it("labels ownership", () => {
    expect(pocketOwnerLabel("mine")).toBe("Mine");
    expect(pocketOwnerLabel("others")).toBe("Held for others");
  });
});
