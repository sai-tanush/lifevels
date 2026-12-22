import { describe, expect, it } from "vitest";
import { extractMerchant, extractVpa, normalizeNarrationText, parseNarration } from "./normalize";

describe("normalize narration", () => {
  it("extracts merchant and VPA from UPI narrations", () => {
    const parsed = parseNarration("UPI-SWIGGY-swiggy@icici-1234567890");
    expect(parsed.channel).toBe("upi");
    expect(parsed.merchant).toBe("SWIGGY");
    expect(parsed.vpa).toBe("swiggy@icici");
    expect(parsed.reference).toBe("1234567890");
    expect(extractVpa("UPI/ZOMATO/zomato@ybl/998877")).toBe("zomato@ybl");
    expect(extractMerchant("UPI-UBER-uber@axis-9988776655")).toBe("UBER");
  });

  it("extracts the merchant from POS narrations", () => {
    const parsed = parseNarration("POS 4321 AMAZON");
    expect(parsed.channel).toBe("pos");
    expect(parsed.merchant).toBe("AMAZON");
    expect(parsed.vpa).toBeNull();
    expect(extractMerchant("POS 9988 DMART STORE")).toBe("DMART STORE");
  });

  it("handles NEFT, IMPS, ATM and cash narrations", () => {
    expect(parseNarration("NEFT-ICIC0000123-SYNTHETIC TRADERS-REF123")).toMatchObject({
      channel: "neft",
      merchant: "SYNTHETIC TRADERS",
    });
    expect(parseNarration("IMPS/P2A/123456789/SYNTHETIC RENT")).toMatchObject({
      channel: "imps",
      merchant: "SYNTHETIC RENT",
    });
    expect(parseNarration("ATM CASH WDL 440011")).toMatchObject({
      channel: "atm",
      merchant: "ATM WITHDRAWAL",
    });
    expect(parseNarration("CASH DEPOSIT BRANCH")).toMatchObject({
      channel: "cash",
      merchant: "CASH DEPOSIT BRANCH",
    });
  });

  it("normalizes text for matching", () => {
    expect(normalizeNarrationText("  UPI-Swiggy   Lunch ")).toBe("upi-swiggy lunch");
  });
});
