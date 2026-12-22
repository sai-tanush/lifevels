import { describe, expect, it } from "vitest";
import { MAX_AGENT_RUPEES, rupeesToPaiseAmount, rupeeAmountSchema } from "./money";

describe("agent rupee to paise conversion", () => {
  it("converts decimal rupees to integer paise", () => {
    expect(rupeesToPaiseAmount(1)).toBe(100);
    expect(rupeesToPaiseAmount(0.1)).toBe(10);
    expect(rupeesToPaiseAmount(1234.56)).toBe(123456);
    expect(rupeesToPaiseAmount(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaiseAmount(MAX_AGENT_RUPEES)).toBe(10_000_000_000);
  });

  it("rejects zero, negative, over-precise and over-cap amounts", () => {
    expect(() => rupeesToPaiseAmount(0)).toThrow(/more than zero/);
    expect(() => rupeesToPaiseAmount(-1)).toThrow(/more than zero/);
    expect(() => rupeesToPaiseAmount(12.345)).toThrow(/2 decimal/);
    expect(() => rupeesToPaiseAmount(MAX_AGENT_RUPEES + 0.01)).toThrow(/too large/);
    expect(() => rupeesToPaiseAmount(Number.NaN)).toThrow(/rupees/);
    expect(rupeeAmountSchema.safeParse(10.99).success).toBe(true);
    expect(rupeeAmountSchema.safeParse(10.999).success).toBe(false);
    expect(rupeeAmountSchema.safeParse(0).success).toBe(false);
    expect(rupeeAmountSchema.safeParse(MAX_AGENT_RUPEES + 1).success).toBe(false);
  });
});
