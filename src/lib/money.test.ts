import { describe, expect, it } from "vitest";
import {
  PAISE_PER_RUPEE,
  formatINR,
  paiseToRupees,
  parseRupeesToPaise,
  rupeesToPaise,
  sumPaise,
} from "./money";
import { parseAmountToPaise } from "@/components/finance/utils";

describe("paise conversions", () => {
  it("converts rupees to integer paise", () => {
    expect(PAISE_PER_RUPEE).toBe(100);
    expect(rupeesToPaise(1)).toBe(100);
    expect(rupeesToPaise(0.1)).toBe(10);
    expect(rupeesToPaise(12.345)).toBe(1235);
    expect(rupeesToPaise(-1.5)).toBe(-150);
  });

  it("rounds floating point change correctly (₹0.1 + ₹0.2)", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(parseAmountToPaise("0.1+0.2", true)).toBe(30);
    expect(formatINR(30, { decimals: true })).toBe("₹0.30");
  });

  it("converts paise back to rupees", () => {
    expect(paiseToRupees(125050)).toBe(1250.5);
    expect(paiseToRupees(0)).toBe(0);
  });

  it("sums paise while ignoring null and undefined", () => {
    expect(sumPaise([100, null, 250, undefined, -50])).toBe(300);
    expect(sumPaise([])).toBe(0);
  });
});

describe("formatINR", () => {
  it("uses Indian digit grouping at lakh and crore boundaries", () => {
    expect(formatINR(99999 * 100)).toBe("₹99,999");
    expect(formatINR(9999900)).toBe("₹99,999");
    expect(formatINR(100000 * 100)).toBe("₹1,00,000");
    expect(formatINR(10000000)).toBe("₹1,00,000");
    expect(formatINR(10000000 * 100)).toBe("₹1,00,00,000");
    expect(formatINR(1000000000)).toBe("₹1,00,00,000");
    expect(formatINR(125000 * 100)).toBe("₹1,25,000");
  });

  it("formats paise with two decimals when requested", () => {
    expect(formatINR(123456, { decimals: true })).toBe("₹1,234.56");
    expect(formatINR(123450, { decimals: true })).toBe("₹1,234.50");
    expect(formatINR(30, { decimals: true })).toBe("₹0.30");
  });

  it("handles negative values and explicit plus signs", () => {
    expect(formatINR(-1234500)).toBe("-₹12,345");
    expect(formatINR(1234500, { signed: true })).toBe("+₹12,345");
    expect(formatINR(0, { signed: true })).toBe("₹0");
  });

  it("uses compact Indian units for large amounts", () => {
    expect(formatINR(120000 * 100, { compact: true })).toBe("₹1.2L");
    expect(formatINR(100000 * 100, { compact: true })).toBe("₹1L");
    expect(formatINR(34000000 * 100, { compact: true })).toBe("₹3.4Cr");
    expect(formatINR(-120000 * 100, { compact: true })).toBe("-₹1.2L");
  });
});

describe("parseRupeesToPaise", () => {
  it("parses plain, grouped and prefixed rupee strings", () => {
    expect(parseRupeesToPaise("1250")).toBe(125000);
    expect(parseRupeesToPaise("1,25,000")).toBe(12500000);
    expect(parseRupeesToPaise("₹1,250.50")).toBe(125050);
    expect(parseRupeesToPaise(" 99.5 ")).toBe(9950);
  });

  it("rejects non-numeric and over-precise input", () => {
    expect(parseRupeesToPaise("")).toBeNull();
    expect(parseRupeesToPaise("abc")).toBeNull();
    expect(parseRupeesToPaise("12.345")).toBeNull();
    expect(parseRupeesToPaise("12.")).toBeNull();
    expect(parseRupeesToPaise("1e3")).toBeNull();
    expect(parseRupeesToPaise("₹")).toBeNull();
  });

  it("does not accept expressions unless math mode is enabled", () => {
    expect(parseRupeesToPaise("120+80")).toBeNull();
    expect(parseAmountToPaise("120+80", true)).toBe(20000);
    expect(parseAmountToPaise("0.1+0.2", true)).toBe(30);
  });
});
