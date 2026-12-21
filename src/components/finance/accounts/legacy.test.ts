import { describe, expect, it } from "vitest";
import {
  groupLegacyLabels,
  legacyLabelTitle,
  planLegacyAssignments,
  suggestAccountType,
} from "./legacy";

describe("groupLegacyLabels", () => {
  it("sums counts per trimmed label and combines blank labels", () => {
    expect(
      groupLegacyLabels([
        { account: "UPI", count: 2 },
        { account: " UPI ", count: 1 },
        { account: null, count: 3 },
        { account: "", count: 1 },
        { account: "Card", count: 5 },
      ]),
    ).toEqual([
      { label: "Card", count: 5 },
      { label: "", count: 4 },
      { label: "UPI", count: 3 },
    ]);
  });

  it("titles blank labels", () => {
    expect(legacyLabelTitle("")).toBe("No label");
    expect(legacyLabelTitle("  Cash ")).toBe("Cash");
  });
});

describe("suggestAccountType", () => {
  it("guesses a sensible account type from the old label", () => {
    expect(suggestAccountType("Card")).toBe("credit_card");
    expect(suggestAccountType("Cash")).toBe("cash");
    expect(suggestAccountType("UPI")).toBe("wallet");
    expect(suggestAccountType("Bank")).toBe("savings");
    expect(suggestAccountType("Other")).toBe("other");
  });
});

describe("planLegacyAssignments", () => {
  const accounts = [
    { id: "a1", name: "HDFC" },
    { id: "a2", name: "Amex" },
  ];

  it("maps labels to existing accounts, creates new ones and skips untargeted labels", () => {
    expect(
      planLegacyAssignments(
        [
          { label: "Bank", accountId: "a1" },
          { label: "Card", accountId: "a2" },
          { label: "UPI", accountId: null, newAccountName: "Paytm wallet" },
          { label: "Old", accountId: null, newAccountName: "  HDFC  " },
          { label: "Skip me", accountId: null },
          { label: "Unknown", accountId: "missing" },
        ],
        accounts,
      ),
    ).toEqual([
      { label: "Bank", kind: "existing", accountId: "a1" },
      { label: "Card", kind: "existing", accountId: "a2" },
      { label: "UPI", kind: "create", name: "Paytm wallet" },
      { label: "Old", kind: "existing", accountId: "a1" },
    ]);
  });
});
