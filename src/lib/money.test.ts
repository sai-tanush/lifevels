import { describe, expect, it } from "vitest";
import {
  MAX_AMOUNT_PAISE,
  MAX_AMOUNT_RUPEES,
  PAISE_PER_RUPEE,
  formatINR,
  paiseToRupees,
  parseAmount,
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

  it("shows fractional paise by default and keeps whole rupees concise", () => {
    expect(formatINR(25055)).toBe("₹250.55");
    expect(formatINR(123450)).toBe("₹1,234.50");
    expect(formatINR(30)).toBe("₹0.30");
    expect(formatINR(-25055)).toBe("-₹250.55");
    expect(formatINR(15000000)).toBe("₹1,50,000");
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

describe("parseAmount", () => {
  const cases: Array<{
    input: string;
    options?: Parameters<typeof parseAmount>[1];
    paise?: number;
    code?: string;
    message?: string;
  }> = [
    { input: "1,50,000", paise: 15000000 },
    { input: "150,000", paise: 15000000 },
    { input: "₹ 2,000.50", paise: 200050 },
    { input: "₹1,250.50", paise: 125050 },
    { input: " 99.5 ", paise: 9950 },
    { input: "250.55", paise: 25055 },
    { input: "0.1+0.2", options: { allowMath: true }, paise: 30 },
    { input: "120+80", options: { allowMath: true }, paise: 20000 },
    { input: "120+80", code: "invalid", message: "Enter a valid amount, numbers only." },
    { input: "1e9", code: "invalid", message: "Enter a valid amount, numbers only." },
    { input: "abc", code: "invalid", message: "Enter a valid amount, numbers only." },
    { input: "+500", code: "invalid", message: "Enter a valid amount, numbers only." },
    { input: "12.", code: "invalid", message: "Enter a valid amount, numbers only." },
    { input: "-500", code: "negative", message: "Amount can't be negative." },
    { input: "-500", options: { allowNegative: true }, paise: -50000 },
    { input: "250.555", code: "decimals", message: "Use at most 2 decimal places." },
    { input: "0", code: "zero", message: "Amount must be more than zero." },
    { input: "0", options: { allowZero: true }, paise: 0 },
    {
      input: "99999999999999",
      code: "tooLarge",
      message: "That amount is too large.",
    },
    {
      input: "1,00,00,00,000",
      options: { allowZero: true },
      paise: MAX_AMOUNT_PAISE,
    },
    {
      input: "1,00,00,00,001",
      code: "tooLarge",
      message: "That amount is too large.",
    },
    { input: "1000000000", paise: MAX_AMOUNT_RUPEES * PAISE_PER_RUPEE },
    { input: "", code: "empty", message: "Enter an amount first." },
    { input: "₹", code: "empty", message: "Enter an amount first." },
  ];

  it.each(cases)("parses $input as $paise $code", ({ input, options, paise, code, message }) => {
    const result = parseAmount(input, options);
    if (code) {
      expect(result).toEqual({ ok: false, code, message });
    } else {
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.paise).toBe(paise);
    }
  });
});

describe("parseRupeesToPaise", () => {
  it("parses plain, grouped and prefixed rupee strings", () => {
    expect(parseRupeesToPaise("1250")).toBe(125000);
    expect(parseRupeesToPaise("1,25,000")).toBe(12500000);
    expect(parseRupeesToPaise("₹1,250.50")).toBe(125050);
    expect(parseRupeesToPaise(" 99.5 ")).toBe(9950);
  });

  it("rejects non-numeric, negative and over-precise input", () => {
    expect(parseRupeesToPaise("")).toBeNull();
    expect(parseRupeesToPaise("abc")).toBeNull();
    expect(parseRupeesToPaise("-500")).toBeNull();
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
