import { describe, expect, it } from "vitest";
import { mergeAccountActivity } from "./activity";

const baseTransfer = {
  date: "2027-01-10",
  amountPaise: 1_000_00,
  fromAccountId: null,
  fromPocketId: null,
  fromHoldingId: null,
  toAccountId: null,
  toPocketId: null,
  toHoldingId: null,
  note: null,
  createdAt: null,
};

describe("mergeAccountActivity", () => {
  it("merges transactions and transfers newest first with directional labels", () => {
    const items = mergeAccountActivity({
      accountId: "hdfc",
      transactions: [
        {
          id: "tx1",
          date: "2027-01-09",
          amountPaise: 500_00,
          type: "expense",
          categoryName: "Food",
          categoryColor: "red",
          categoryIcon: "utensils",
          accountId: "hdfc",
          pocketId: "friends",
          note: "Lunch",
          createdAt: 2,
        },
        {
          id: "tx-other",
          date: "2027-01-11",
          amountPaise: 900_00,
          type: "expense",
          categoryName: "Food",
          categoryColor: "red",
          categoryIcon: "utensils",
          accountId: "icici",
          pocketId: null,
          note: "Elsewhere",
          createdAt: 3,
        },
      ],
      transfers: [
        { ...baseTransfer, id: "t-out", date: "2027-01-12", fromAccountId: "hdfc", toAccountId: "icici", createdAt: 1 },
        { ...baseTransfer, id: "t-in", date: "2027-01-08", fromAccountId: "amex", toAccountId: "hdfc", createdAt: 1 },
        {
          ...baseTransfer,
          id: "t-sip",
          date: "2027-01-07",
          fromAccountId: "hdfc",
          fromHoldingId: null,
          toHoldingId: "fund",
        },
      ],
      accountNames: new Map([
        ["hdfc", "HDFC"],
        ["icici", "ICICI"],
        ["amex", "Amex"],
      ]),
      pocketNames: new Map([["friends", "Friends group"]]),
      holdingNames: new Map([["fund", "Index Fund"]]),
    });

    expect(items.map((item) => item.id)).toEqual(["t-out", "tx1", "t-in", "t-sip"]);
    expect(items[0]).toMatchObject({ kind: "transfer", direction: "out", label: "→ ICICI" });
    expect(items[1]).toMatchObject({ kind: "transaction", pocketName: "Friends group" });
    expect(items[2]).toMatchObject({ kind: "transfer", direction: "in", label: "← Amex" });
    expect(items[3]).toMatchObject({ kind: "transfer", direction: "out", label: "→ Index Fund" });
  });

  it("labels pocket moves inside the same account", () => {
    const items = mergeAccountActivity({
      accountId: "hdfc",
      transactions: [],
      transfers: [
        {
          ...baseTransfer,
          id: "internal",
          fromAccountId: "hdfc",
          fromPocketId: null,
          toAccountId: "hdfc",
          toPocketId: "p1",
        },
        {
          ...baseTransfer,
          id: "from-outside",
          toAccountId: "hdfc",
          note: "Opening",
        },
      ],
      accountNames: new Map([["hdfc", "HDFC"]]),
      pocketNames: new Map([["p1", "Friends group"]]),
    });

    expect(items.find((item) => item.id === "internal")).toMatchObject({
      direction: "internal",
      label: "Unassigned → Friends group",
    });
    expect(items.find((item) => item.id === "from-outside")).toMatchObject({
      direction: "in",
      label: "← Outside",
    });
  });
});
