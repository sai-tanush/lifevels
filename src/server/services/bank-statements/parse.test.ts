import { describe, expect, it } from "vitest";
import {
  SYNTHETIC_AXIS_STATEMENT,
  SYNTHETIC_GENERIC_STATEMENT,
  SYNTHETIC_HDFC_STATEMENT,
  SYNTHETIC_ICICI_STATEMENT,
  SYNTHETIC_KOTAK_STATEMENT,
  SYNTHETIC_SBI_STATEMENT,
} from "./fixtures";
import { parseStatementDate } from "./dates";
import { amountTypeHint, parseAmountPaise } from "./money";
import { parseStatement } from "./parse";

describe("statement date parsing", () => {
  it("parses Indian statement date styles", () => {
    expect(parseStatementDate("01/04/25")).toBe("2025-04-01");
    expect(parseStatementDate("01/04/2025")).toBe("2025-04-01");
    expect(parseStatementDate("01-04-2025")).toBe("2025-04-01");
    expect(parseStatementDate("01-Apr-2025")).toBe("2025-04-01");
    expect(parseStatementDate("1 Apr 25")).toBe("2025-04-01");
    expect(parseStatementDate("2025-04-01")).toBe("2025-04-01");
  });

  it("rejects impossible dates", () => {
    expect(parseStatementDate("32/04/2025")).toBeNull();
    expect(parseStatementDate("31-Feb-2025")).toBeNull();
    expect(parseStatementDate("not a date")).toBeNull();
  });
});

describe("Indian amount parsing", () => {
  it("parses lakh grouping, currency symbols and suffixes", () => {
    expect(parseAmountPaise("1,23,456.78")).toBe(12_345_678);
    expect(parseAmountPaise("₹1,000")).toBe(100_000);
    expect(parseAmountPaise("Rs. 250.50")).toBe(25_050);
    expect(parseAmountPaise("1,000.00 Cr")).toBe(100_000);
    expect(parseAmountPaise("(250.50)")).toBe(-25_050);
    expect(parseAmountPaise("-500")).toBe(-50_000);
    expect(parseAmountPaise("-")).toBeNull();
    expect(parseAmountPaise("0.00")).toBe(0);
    expect(amountTypeHint("500.00 Cr")).toBe("income");
    expect(amountTypeHint("500.00 Dr")).toBe("expense");
  });
});

describe("bank statement parsers", () => {
  it("parses an HDFC statement", () => {
    const statement = parseStatement(SYNTHETIC_HDFC_STATEMENT);
    expect(statement).toMatchObject({
      bank: "hdfc",
      bankName: "HDFC Bank",
      accountTail: "4321",
      from: "2025-04-01",
      to: "2025-04-30",
      openingPaise: 5_000_000,
      closingPaise: 5_818_950,
      unreadable: 0,
    });
    expect(statement.rows).toHaveLength(6);
    expect(statement.rows[0]).toMatchObject({
      date: "2025-04-01",
      amountPaise: 25_000,
      type: "expense",
      narration: "UPI-SWIGGY-swiggy@icici-1234567890",
      balancePaise: 4_975_000,
      reconciled: true,
    });
    expect(statement.rows[1]).toMatchObject({
      amountPaise: 2_500_000,
      type: "income",
      balancePaise: 7_475_000,
    });
    expect(statement.rows.every((row) => row.reconciled !== false)).toBe(true);
  });

  it("parses an SBI statement with a multi-line narration", () => {
    const statement = parseStatement(SYNTHETIC_SBI_STATEMENT);
    expect(statement).toMatchObject({
      bank: "sbi",
      accountTail: "8901",
      from: "2025-04-01",
      to: "2025-04-30",
      openingPaise: 2_500_000,
      closingPaise: 3_055_000,
      unreadable: 0,
    });
    expect(statement.rows).toHaveLength(3);
    expect(statement.rows[0]).toMatchObject({ amountPaise: 45_000, type: "expense" });
    expect(statement.rows[1]).toMatchObject({
      amountPaise: 800_000,
      type: "income",
      narration: expect.stringContaining("SYNTHETIC CONSULTING SERVICES"),
    });
    expect(statement.rows.every((row) => row.reconciled !== false)).toBe(true);
  });

  it("parses ICICI statements with serial numbers", () => {
    const statement = parseStatement(SYNTHETIC_ICICI_STATEMENT);
    expect(statement).toMatchObject({
      bank: "icici",
      accountTail: "9876",
      from: "2025-04-01",
      to: "2025-04-30",
      openingPaise: 2_000_000,
      closingPaise: 6_885_100,
      unreadable: 0,
    });
    expect(statement.rows).toHaveLength(3);
    expect(statement.rows[2]).toMatchObject({
      date: "2025-04-03",
      amountPaise: 64_900,
      type: "expense",
    });
    expect(statement.rows.every((row) => row.reconciled !== false)).toBe(true);
  });

  it("parses Axis statements", () => {
    const statement = parseStatement(SYNTHETIC_AXIS_STATEMENT);
    expect(statement).toMatchObject({
      bank: "axis",
      accountTail: "5678",
      from: "2025-04-01",
      to: "2025-04-30",
      openingPaise: 1_000_000,
      closingPaise: 994_500,
      unreadable: 0,
    });
    expect(statement.rows).toHaveLength(2);
    expect(statement.rows[1]).toMatchObject({ amountPaise: 4_500, type: "income" });
    expect(statement.rows.every((row) => row.reconciled !== false)).toBe(true);
  });

  it("parses Kotak statements", () => {
    const statement = parseStatement(SYNTHETIC_KOTAK_STATEMENT);
    expect(statement).toMatchObject({
      bank: "kotak",
      accountTail: "4567",
      from: "2025-04-01",
      to: "2025-04-30",
      openingPaise: 1_000_000,
      closingPaise: 476_000,
      unreadable: 0,
    });
    expect(statement.rows).toHaveLength(2);
    expect(statement.rows[1]).toMatchObject({ amountPaise: 400_000, type: "expense" });
    expect(statement.rows.every((row) => row.reconciled !== false)).toBe(true);
  });

  it("falls back to the generic table parser", () => {
    const statement = parseStatement(SYNTHETIC_GENERIC_STATEMENT);
    expect(statement).toMatchObject({
      bank: "generic",
      bankName: "Bank statement",
      accountTail: "4567",
      from: "2025-05-01",
      to: "2025-05-31",
      openingPaise: 1_000_000,
      closingPaise: 2_417_000,
      unreadable: 0,
    });
    expect(statement.rows).toHaveLength(2);
    expect(statement.rows[0]).toMatchObject({ amountPaise: 83_000, type: "expense" });
    expect(statement.rows[1]).toMatchObject({ amountPaise: 1_500_000, type: "income" });
  });

  it("parses a generic amount and balance table with Cr suffix", () => {
    const text = `Synthetic Bank
Account No: 5551234567
Statement Period: 01/05/2025 to 31/05/2025
Opening Balance: 5,000.00
Date Particulars Amount Balance
10/05/2025 UPI-SWIGGY-swiggy@icici -250.00 4,750.00
11/05/2025 SALARY CREDIT 5,000.00 Cr 9,750.00
Closing Balance: 9,750.00`;
    const statement = parseStatement(text);
    expect(statement.rows).toHaveLength(2);
    expect(statement.rows[0]).toMatchObject({
      amountPaise: 25_000,
      type: "expense",
      balancePaise: 475_000,
      reconciled: true,
    });
    expect(statement.rows[1]).toMatchObject({
      amountPaise: 500_000,
      type: "income",
      balancePaise: 975_000,
      reconciled: true,
    });
  });

  it("flags rows whose running balance does not reconcile", () => {
    const broken = SYNTHETIC_HDFC_STATEMENT.replace(
      "06/04/25 UPI-CREDIT CARD PAYMENT-cardpay-REF5566 00000000000000 06/04/25 5,000.00 0.00 58,189.50",
      "06/04/25 UPI-CREDIT CARD PAYMENT-cardpay-REF5566 00000000000000 06/04/25 5,000.00 0.00 58,000.00",
    );
    const statement = parseStatement(broken);
    expect(statement.rows).toHaveLength(6);
    expect(statement.rows.slice(0, 5).every((row) => row.reconciled !== false)).toBe(true);
    expect(statement.rows[5].reconciled).toBe(false);
  });

  it("counts broken transaction lines as unreadable", () => {
    const broken = SYNTHETIC_HDFC_STATEMENT.replace(
      "Closing Balance: 58,189.50",
      "32/04/2025 BROKEN LINE 100.00 0.00 58,089.50\nClosing Balance: 58,189.50",
    );
    const statement = parseStatement(broken);
    expect(statement.rows).toHaveLength(6);
    expect(statement.unreadable).toBe(1);
  });

  it("uses a bank hint when provided", () => {
    const text = SYNTHETIC_GENERIC_STATEMENT.replace("Synthetic Co-operative Bank", "Statement");
    expect(parseStatement(text, "HDFC Bank").bank).toBe("hdfc");
  });
});
