import { describe, expect, it } from "vitest";
import { mapCsvRows, parseSignedAmount } from "./csv";

describe("parseSignedAmount", () => {
  it("parses signed bank amounts with grouping and currency prefixes", () => {
    expect(parseSignedAmount("-250")).toBe(-250);
    expect(parseSignedAmount("₹1,25,000.50")).toBe(125000.5);
    expect(parseSignedAmount("(1,000)")).toBe(-1000);
    expect(parseSignedAmount("Rs. 500")).toBe(500);
    expect(parseSignedAmount("0")).toBe(0);
  });

  it("rejects invalid, over-precise and oversized amounts", () => {
    expect(parseSignedAmount("abc")).toBeNull();
    expect(parseSignedAmount("1e9")).toBeNull();
    expect(parseSignedAmount("12.345")).toBeNull();
    expect(parseSignedAmount("99999999999999")).toBeNull();
  });
});

describe("mapCsvRows", () => {
  const headers = ["Date", "Description", "Amount"];
  const mapping = { dateCol: 0, descCol: 1, amountCol: 2, debitCol: -1, creditCol: -1 };

  it("skips rows with amounts outside the shared limits", () => {
    const result = mapCsvRows(
      [
        ["2026-12-01", "Lunch", "-250"],
        ["2026-12-02", "Huge", "99999999999999"],
      ],
      headers,
      mapping,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ amountPaise: 25000, type: "expense" });
    expect(result.invalid).toBe(1);
  });
});
