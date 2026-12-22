import { describe, expect, it } from "vitest";
import { parseAmount } from "./normalize";
import { resolveDateExpression } from "./dates";

describe("parseAmount", () => {
  const valid: Array<[string, number, boolean?]> = [
    ["450", 450],
    ["₹450", 450],
    ["Rs 450", 450],
    ["rs. 99.50", 99.5],
    ["INR 1200", 1200],
    ["4.5k", 4500],
    ["4.5 K", 4500],
    ["1.2 lakh", 120_000],
    ["1.2 lakhs", 120_000],
    ["2 lakh", 200_000],
    ["2,50,000", 250_000],
    ["2,500.50", 2500.5],
    ["1,00,000", 100_000],
    ["four fifty", 450],
    ["four hundred fifty", 450],
    ["one thousand two hundred", 1200],
    ["twenty five", 25],
    ["two lakh fifty thousand", 250_000],
    ["one lakh twenty five thousand", 125_000],
    ["fifty", 50],
    ["ninety nine", 99],
    ["four fifty five", 455],
    ["four point five k", 4500],
    ["1 crore", 10_000_000],
    ["2 cr", 20_000_000],
    ["1.5 million", 1_500_000],
    ["2.5 thousand", 2500],
    ["three thousand", 3000],
    ["rupees one thousand two hundred", 1200],
    ["₹ 1,25,000", 125_000],
    ["450/-", 450],
    ["99.50 rupees", 99.5],
    ["one hundred", 100],
    ["seven", 7],
    ["12.75", 12.75],
    ["five hundred", 500],
    ["seventy five", 75],
    ["1.2k", 1200],
    ["around 500", 500, true],
    ["about 2.5k", 2500, true],
    ["approx four fifty", 450, true],
  ];

  it.each(valid)("parses %s as %d", (raw, expected, approximate) => {
    const result = parseAmount(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(expected);
    expect(result.approximate).toBe(Boolean(approximate));
  });

  it("passes numbers through", () => {
    expect(parseAmount(450)).toEqual({ ok: true, value: 450, approximate: false });
    expect(parseAmount(99.5)).toEqual({ ok: true, value: 99.5, approximate: false });
    expect(parseAmount(-50)).toEqual({ ok: true, value: -50, approximate: false });
  });

  it.each([
    "4 50",
    "450 or 500",
    "450/500",
    "between 400 and 500",
    "",
    "abc",
    "4.5.6",
    "450 500",
  ])("rejects ambiguous or unreadable amount %p and tells the model to ask", (raw) => {
    const result = parseAmount(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.toLowerCase()).toMatch(/ask/);
  });
});

describe("resolveDateExpression", () => {
  const TODAY = "2026-12-22"; // Tuesday
  const table: Array<[string, string | null]> = [
    ["today", "2026-12-22"],
    ["tomorrow", "2026-12-23"],
    ["yesterday", "2026-12-21"],
    ["day after tomorrow", "2026-12-24"],
    ["day before yesterday", "2026-12-20"],
    ["in 3 days", "2026-12-25"],
    ["3 days ago", "2026-12-19"],
    ["next week", "2026-12-29"],
    ["last week", "2026-12-15"],
    ["next Monday", "2026-12-28"],
    ["on Monday", "2026-12-28"],
    ["next Tuesday", "2026-12-29"],
    ["last Friday", "2026-12-18"],
    ["this weekend", "2026-12-26"],
    ["weekend", "2026-12-26"],
    ["next weekend", "2027-01-02"],
    ["end of week", "2026-12-27"],
    ["end of month", "2026-12-31"],
    ["start of month", "2026-12-01"],
    ["end of next month", "2027-01-31"],
    ["on the 3rd", "2027-01-03"],
    ["the 25th", "2026-12-25"],
    ["25 Dec", "2026-12-25"],
    ["Dec 25", "2026-12-25"],
    ["Jan 2", "2027-01-02"],
    ["2027-01-15", "2027-01-15"],
    ["someday", null],
    ["", null],
  ];

  it.each(table)("resolves %p to %p", (phrase, expected) => {
    expect(resolveDateExpression(phrase, TODAY)).toBe(expected);
  });
});
