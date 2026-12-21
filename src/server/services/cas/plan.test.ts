import { describe, expect, it } from "vitest";
import {
  buildCasPreview,
  casImportKey,
  casTransactionAmountPaise,
  casTransactionDirection,
  casValuationDate,
  casValuationValuePaise,
  type CasHoldingMatchCandidate,
} from "./plan";
import { parseCas } from "./parse";
import { SYNTHETIC_CAMS_CAS_TEXT } from "./fixtures";

const existingHolding: CasHoldingMatchCandidate = {
  id: "holding-focus",
  name: "Bluebird Focused Equity Fund - Direct Plan - Growth",
  type: "mutual_fund",
  platform: "Groww",
  amfiCode: null,
};

describe("CAS helpers", () => {
  it("maps transaction types to transfer direction", () => {
    expect(casTransactionDirection("purchase")).toBe("in");
    expect(casTransactionDirection("sip")).toBe("in");
    expect(casTransactionDirection("switch_in")).toBe("in");
    expect(casTransactionDirection("redemption")).toBe("out");
    expect(casTransactionDirection("switch_out")).toBe("out");
    expect(casTransactionDirection("other")).toBeNull();
  });

  it("falls back to units × NAV when the amount is missing", () => {
    expect(
      casTransactionAmountPaise({
        type: "sip",
        description: "SIP Purchase",
        date: "2024-04-15",
        amountPaise: 0,
        units: 2,
        nav: 125,
      }),
    ).toBe(25_000);
    expect(
      casTransactionAmountPaise({
        type: "sip",
        description: "SIP Purchase",
        date: "2024-04-15",
        amountPaise: 50_000,
        units: 2,
        nav: 125,
      }),
    ).toBe(50_000);
  });

  it("builds a stable dedupe key from folio, date, amount and units", () => {
    expect(
      casImportKey(" 90001234 / 57 ", {
        date: "2024-04-05",
        amountPaise: 500_000,
        units: 25.123,
      }),
    ).toBe("cas:90001234%2F57:2024-04-05:500000:251230");
    expect(casImportKey(null, { date: "2024-04-05", amountPaise: 100, units: 1 })).toBe(
      "cas::2024-04-05:100:10000",
    );
  });

  it("computes valuation value and date from the scheme or statement", () => {
    const statement = parseCas(SYNTHETIC_CAMS_CAS_TEXT);
    const scheme = statement.schemes[0];
    expect(casValuationValuePaise(scheme)).toBe(3_397_213);
    expect(casValuationDate(statement, scheme)).toBe("2025-01-31");
    expect(casValuationValuePaise({ ...scheme, units: 10, nav: null, valuePaise: 12_345 })).toBe(
      12_345,
    );
    expect(casValuationDate(statement, { ...scheme, valuationDate: "2025-01-30" })).toBe(
      "2025-01-31",
    );
    expect(casValuationDate({ ...statement, statementDate: null }, scheme)).toBe("2025-01-31");
    expect(
      casValuationDate({ ...statement, statementDate: null }, { ...scheme, valuationDate: null }),
    ).toBeNull();
  });
});

describe("buildCasPreview", () => {
  it("shows new and matched schemes, transactions to add and duplicates", () => {
    const statement = parseCas(SYNTHETIC_CAMS_CAS_TEXT);
    const existingKey = casImportKey("90001234/57", {
      date: "2024-04-05",
      amountPaise: 500_000,
      units: 25.123,
    });
    const preview = buildCasPreview(statement, [existingHolding], [existingKey]);

    expect(preview.totals).toMatchObject({
      newSchemes: 1,
      matchedSchemes: 1,
      duplicatesSkipped: 1,
      unreadableLines: 0,
    });
    // 6 importable transactions, one of which is already saved.
    expect(preview.totals.transactionsToAdd).toBe(5);

    const [equity, liquid] = preview.schemes;
    expect(equity.match).toEqual({
      status: "matched",
      holdingId: "holding-focus",
      holdingName: existingHolding.name,
    });
    expect(equity.valuePaise).toBe(3_397_213);
    expect(equity.valuationDate).toBe("2025-01-31");
    expect(equity.transactions).toHaveLength(5);
    expect(equity.transactions[0]).toMatchObject({
      type: "sip",
      direction: "in",
      amountPaise: 500_000,
      duplicate: true,
    });
    expect(equity.transactions[2]).toMatchObject({
      type: "redemption",
      direction: "out",
      amountPaise: 200_000,
      duplicate: false,
    });
    expect(liquid.match).toEqual({ status: "new" });
    expect(liquid.transactions).toHaveLength(1);
  });

  it("matches by AMFI code first and skips zero-amount or other transactions", () => {
    const statement = parseCas(SYNTHETIC_CAMS_CAS_TEXT);
    const customHolding: CasHoldingMatchCandidate = {
      id: "holding-liquid",
      name: "My own label for the liquid fund",
      type: "mutual_fund",
      platform: null,
      amfiCode: "100102",
    };
    const modified = {
      ...statement,
      schemes: statement.schemes.map((scheme, index) =>
        index === 0
          ? {
              ...scheme,
              transactions: [
                ...scheme.transactions,
                {
                  type: "other" as const,
                  description: "Dividend Reinvestment",
                  date: "2024-12-01",
                  amountPaise: 0,
                  units: 1,
                  nav: 240,
                },
                {
                  type: "purchase" as const,
                  description: "Purchase",
                  date: "2024-12-02",
                  amountPaise: 0,
                  units: 0,
                  nav: null,
                },
              ],
            }
          : scheme,
      ),
    };
    const preview = buildCasPreview(modified, [customHolding]);
    expect(preview.schemes[1].match).toEqual({
      status: "matched",
      holdingId: "holding-liquid",
      holdingName: customHolding.name,
    });
    expect(preview.schemes[0].transactions).toHaveLength(5);
    expect(preview.totals.transactionsToAdd).toBe(6);
  });

  it("deduplicates identical rows within one statement", () => {
    const statement = parseCas(SYNTHETIC_CAMS_CAS_TEXT);
    const duplicate = statement.schemes[0].transactions[0];
    const modified = {
      ...statement,
      schemes: [
        { ...statement.schemes[0], transactions: [duplicate, duplicate] },
        statement.schemes[1],
      ],
    };
    const preview = buildCasPreview(modified, []);
    expect(preview.schemes[0].transactions.map((transaction) => transaction.duplicate)).toEqual([
      false,
      true,
    ]);
    expect(preview.totals.transactionsToAdd).toBe(2);
    expect(preview.totals.duplicatesSkipped).toBe(1);
  });
});
