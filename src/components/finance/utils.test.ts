import { describe, expect, it } from "vitest";
import {
  evaluateMoneyExpression,
  formatMoneyDisplay,
  hasNetWorthBaseline,
  netWorthDeltaCopy,
  netWorthDeltaTone,
  parseAmountToPaise,
  sanitizeMoneyInput,
} from "./utils";

describe("money input helpers", () => {
  it("groups Indian digit placement as you type", () => {
    expect(formatMoneyDisplay("120000")).toBe("1,20,000");
    expect(formatMoneyDisplay("12345678")).toBe("1,23,45,678");
    expect(formatMoneyDisplay("120000.5")).toBe("1,20,000.5");
    expect(formatMoneyDisplay("120000.")).toBe("1,20,000.");
    expect(formatMoneyDisplay("")).toBe("");
  });

  it("formats expressions token by token", () => {
    expect(formatMoneyDisplay("1200+80")).toBe("1,200+80");
  });

  it("strips formatting but keeps invalid input for validation", () => {
    expect(sanitizeMoneyInput("₹1,20,000")).toBe("120000");
    expect(sanitizeMoneyInput("120+80")).toBe("120+80");
    expect(sanitizeMoneyInput("120+80")).toBe("120+80");
    expect(sanitizeMoneyInput("120abc+80")).toBe("120abc+80");
    expect(sanitizeMoneyInput("12.345")).toBe("12.345");
    expect(sanitizeMoneyInput("1e9")).toBe("1e9");
    expect(sanitizeMoneyInput("-500")).toBe("-500");
  });

  it("evaluates quick math with precedence and parentheses", () => {
    expect(evaluateMoneyExpression("120+80")).toBe(200);
    expect(evaluateMoneyExpression("1200 - 200")).toBe(1000);
    expect(evaluateMoneyExpression("2*3+4")).toBe(10);
    expect(evaluateMoneyExpression("(2+3)*4")).toBe(20);
    expect(evaluateMoneyExpression("120/4")).toBe(30);
    expect(evaluateMoneyExpression("")).toBeNull();
    expect(evaluateMoneyExpression("120+")).toBeNull();
    expect(evaluateMoneyExpression("abc")).toBeNull();
  });

  it("converts amounts and math expressions to integer paise", () => {
    expect(parseAmountToPaise("1,25,000")).toBe(12500000);
    expect(parseAmountToPaise("120+80", true)).toBe(20000);
    expect(parseAmountToPaise("120+80")).toBeNull();
    expect(parseAmountToPaise("120+", true)).toBeNull();
  });
});

describe("net worth baseline and delta copy", () => {
  it.each([
    ["2026-11-01", "2026-12-24", true],
    ["2026-11-30", "2026-12-24", true],
    ["2025-12-31", "2027-01-01", true],
    ["2026-12-01", "2026-12-24", false],
    ["2026-12-24", "2026-12-24", false],
    [null, "2026-12-24", false],
    ["", "2026-12-24", false],
    ["not-a-date", "2026-12-24", false],
  ])("hasNetWorthBaseline(%j, %j) -> %s", (earliest, today, expected) => {
    expect(hasNetWorthBaseline(earliest, today)).toBe(expected);
  });

  it("hides the vs last month delta on day one", () => {
    expect(netWorthDeltaCopy(15_000_000, false)).toBe("Started this month");
    expect(netWorthDeltaTone(15_000_000, false)).toBe("muted");
  });

  it("formats the delta once there is a prior-month baseline", () => {
    expect(netWorthDeltaCopy(15_000_000, true)).toBe("+₹1,50,000 vs last month");
    expect(netWorthDeltaCopy(-500_000, true)).toBe("−₹5,000 vs last month");
    expect(netWorthDeltaCopy(0, true)).toBe("No change vs last month");
    expect(netWorthDeltaTone(15_000_000, true)).toBe("positive");
    expect(netWorthDeltaTone(-500_000, true)).toBe("negative");
    expect(netWorthDeltaTone(0, true)).toBe("muted");
  });
});
