import { describe, expect, it } from "vitest";
import { parseCas, parseCasDate } from "./parse";
import {
  SYNTHETIC_CAMS_CAS_TEXT,
  SYNTHETIC_KFINTECH_CAS_TEXT,
} from "./fixtures";

describe("parseCasDate", () => {
  it("reads the date styles used by CAS statements", () => {
    expect(parseCasDate("31-Jan-2025")).toBe("2025-01-31");
    expect(parseCasDate("05/04/2024")).toBe("2024-04-05");
    expect(parseCasDate("28-Feb-2025")).toBe("2025-02-28");
    expect(parseCasDate("2025-03-09")).toBe("2025-03-09");
    expect(parseCasDate("31-Feb-2025")).toBeNull();
    expect(parseCasDate("not a date")).toBeNull();
  });
});

describe("parseCas", () => {
  it("parses a synthetic CAMS detailed statement", () => {
    const statement = parseCas(SYNTHETIC_CAMS_CAS_TEXT);
    expect(statement.statementDate).toBe("2025-01-31");
    expect(statement.unreadableLines).toBe(0);
    expect(statement.schemes).toHaveLength(2);

    const [equity, liquid] = statement.schemes;
    expect(equity).toMatchObject({
      folio: "90001234/57",
      amc: "Bluebird Mutual Fund",
      name: "Bluebird Focused Equity Fund - Direct Plan - Growth",
      isin: "INF000A01001",
      amfiCode: "100101",
      units: 138.323,
      nav: 245.6,
      valuePaise: 3_397_213,
      valuationDate: "2025-01-31",
    });
    expect(equity.transactions.map((transaction) => transaction.type)).toEqual([
      "sip",
      "sip",
      "redemption",
      "switch_out",
      "switch_in",
    ]);
    expect(equity.transactions[0]).toMatchObject({
      date: "2024-04-05",
      amountPaise: 500_000,
      units: 25.123,
      nav: 199.02,
    });
    expect(equity.transactions[2]).toMatchObject({
      type: "redemption",
      date: "2024-06-20",
      amountPaise: 200_000,
      units: 9,
      nav: 222.22,
    });
    expect(equity.transactions[3].description).toContain("Switch Out");
    expect(equity.transactions[4].description).toContain("Switch In");

    expect(liquid).toMatchObject({
      folio: "90001234/57",
      amc: "Bluebird Mutual Fund",
      isin: "INF000A01002",
      amfiCode: "100102",
      units: 500,
      nav: 21.25,
      valuePaise: 1_062_500,
    });
    expect(liquid.transactions).toHaveLength(1);
    expect(liquid.transactions[0].type).toBe("purchase");
  });

  it("parses a synthetic KFintech detailed statement with combined summary lines", () => {
    const statement = parseCas(SYNTHETIC_KFINTECH_CAS_TEXT);
    expect(statement.statementDate).toBe("2025-02-28");
    expect(statement.unreadableLines).toBe(0);
    expect(statement.schemes).toHaveLength(2);

    const [midcap, shortTerm] = statement.schemes;
    expect(midcap).toMatchObject({
      folio: "77004567/11",
      amc: "Crescent Mutual Fund",
      name: "Crescent Mid Cap Fund - Regular Plan - Growth",
      isin: "INF000B02001",
      amfiCode: "200201",
      units: 19.445,
      nav: 215.6,
      valuePaise: 419_235,
      valuationDate: "2025-02-28",
    });
    expect(midcap.transactions.map((transaction) => transaction.type)).toEqual([
      "sip",
      "sip",
      "switch_out",
    ]);
    expect(shortTerm).toMatchObject({
      name: "Crescent Short Term Fund - Direct Plan - Growth",
      isin: "INF000B02002",
      amfiCode: "200202",
      units: 50,
      nav: 20.5,
      valuePaise: 102_500,
    });
    expect(shortTerm.transactions[0].type).toBe("switch_in");
  });

  it("skips and counts unknown lines and unreadable transaction rows", () => {
    const text = [
      SYNTHETIC_CAMS_CAS_TEXT,
      "This line is not part of the statement format",
      "01-Foo-2025 Bad date row 1,000.00 10.000 100.00 10.000",
    ].join("\n");
    const statement = parseCas(text);
    expect(statement.unreadableLines).toBe(2);
    expect(statement.schemes).toHaveLength(2);
  });

  it("handles Scheme: labels, DD/MM/YYYY dates and missing NAV on a row", () => {
    const statement = parseCas(`Folio No: 1 / 2
Scheme: Test Balanced Fund - Growth
ISIN: INF000C03001 AMFI: 300301
01/04/2024 Purchase 1,234.50 10.000 123.45
15/04/2024 SIP Purchase - 2.000 125.00
Closing Balance: 12.000
NAV on 30/04/2024: 130.25
Value: 1,563.00`);
    expect(statement.unreadableLines).toBe(0);
    expect(statement.statementDate).toBeNull();
    expect(statement.schemes).toHaveLength(1);
    const scheme = statement.schemes[0];
    expect(scheme).toMatchObject({
      folio: "1/2",
      name: "Test Balanced Fund - Growth",
      isin: "INF000C03001",
      amfiCode: "300301",
      units: 12,
      nav: 130.25,
      valuePaise: 156_300,
      valuationDate: "2024-04-30",
    });
    expect(scheme.transactions[0]).toMatchObject({
      type: "purchase",
      date: "2024-04-01",
      amountPaise: 123_450,
      units: 10,
      nav: 123.45,
    });
    expect(scheme.transactions[1]).toMatchObject({
      type: "sip",
      date: "2024-04-15",
      amountPaise: 0,
      units: 2,
      nav: 125,
    });
  });
});
