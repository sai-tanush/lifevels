import { describe, expect, it } from "vitest";
import {
  AXIS_ALERT,
  GENERIC_ALERT,
  HDFC_CARD_ALERT,
  HDFC_CARD_BILL_ALERT,
  HDFC_UPI_ALERT,
  ICICI_CARD_ALERT,
  KOTAK_ALERT,
  SBI_ALERT,
  SBI_CARD_ALERT,
  UNREADABLE_ALERT,
} from "./fixtures";
import { parseAlertDate } from "./dates";
import { parseAmountPaise } from "./money";
import {
  detectAlertBank,
  detectAlertType,
  extractAccountHint,
  extractAlertReference,
  parseAlertEmail,
} from "./parse";
import { buildAlertSearchQuery, normalizeSenderList, resolveAlertSenders } from "./query";
import { DEFAULT_ALERT_SENDERS } from "./defaults";

describe("alert parser", () => {
  it("parses HDFC UPI debits with amount, type, last4, merchant, VPA and reference", () => {
    const parsed = parseAlertEmail(HDFC_UPI_ALERT);
    expect(parsed).toMatchObject({
      bank: "hdfc",
      vpa: "syntheticcafe@icici",
      merchant: "SYNTHETIC CAFE",
    });
    expect(parsed?.txn).toMatchObject({
      date: "2026-12-01",
      amountPaise: 45_000,
      type: "expense",
      accountHint: "4321",
      reference: "123456789012",
    });
    expect(parsed?.txn.narration).toContain("SYNTHETIC CAFE");
    expect(parsed?.txn.narration).toContain("syntheticcafe@icici");
  });

  it("parses HDFC card spends", () => {
    const parsed = parseAlertEmail(HDFC_CARD_ALERT);
    expect(parsed?.bank).toBe("hdfc");
    expect(parsed?.merchant).toBe("SYNTHETIC STORE");
    expect(parsed?.txn).toMatchObject({
      date: "2026-12-02",
      amountPaise: 129_900,
      type: "expense",
      accountHint: "5678",
      reference: "AUTH123456",
    });
    expect(parsed?.txn.narration).toBe("POS 5678 SYNTHETIC STORE");
  });

  it("parses SBI debit and card alerts", () => {
    const debit = parseAlertEmail(SBI_ALERT);
    expect(debit).toMatchObject({ bank: "sbi", vpa: "syntheticmarket@ybl" });
    expect(debit?.txn).toMatchObject({
      date: "2026-12-03",
      amountPaise: 87_550,
      type: "expense",
      accountHint: "4321",
      reference: "123456789012",
    });
    expect(debit?.txn.narration).toContain("SYNTHETIC MARKET");

    const card = parseAlertEmail(SBI_CARD_ALERT);
    expect(card?.txn).toMatchObject({
      date: "2026-12-04",
      amountPaise: 210_000,
      type: "expense",
      accountHint: "7654",
      reference: "SBICARD7788",
    });
    expect(card?.txn.narration).toBe("POS 7654 SYNTHETIC BOOKS");
  });

  it("parses ICICI, Axis and Kotak alerts", () => {
    const icici = parseAlertEmail(ICICI_CARD_ALERT);
    expect(icici?.txn).toMatchObject({
      date: "2026-12-05",
      amountPaise: 120_000,
      accountHint: "5678",
      reference: "ICICI123456",
    });
    expect(icici?.txn.narration).toBe("POS 5678 SYNTHETIC ELECTRONICS");

    const axis = parseAlertEmail(AXIS_ALERT);
    expect(axis).toMatchObject({ bank: "axis", vpa: "synthetic.merchant@axisbank" });
    expect(axis?.txn).toMatchObject({
      date: "2026-12-06",
      amountPaise: 75_000,
      accountHint: "8899",
      reference: "AXIS998877",
      type: "expense",
    });
    expect(axis?.txn.narration).toContain("synthetic.merchant@axisbank");

    const kotak = parseAlertEmail(KOTAK_ALERT);
    expect(kotak?.bank).toBe("kotak");
    expect(kotak?.txn).toMatchObject({
      date: "2026-12-07",
      amountPaise: 32_000,
      accountHint: "2468",
      reference: "776655443322",
      type: "expense",
    });
    expect(kotak?.txn.narration).toContain("syntheticmerchant@ybl");
  });

  it("keeps card-bill narrations recognisable as transfers", () => {
    const parsed = parseAlertEmail(HDFC_CARD_BILL_ALERT);
    expect(parsed?.txn).toMatchObject({
      amountPaise: 500_000,
      type: "expense",
      accountHint: "4321",
    });
    expect(parsed?.txn.narration.toLowerCase()).toContain("cardpay");
    expect(parsed?.txn.narration.toLowerCase()).toContain("credit card payment");
  });

  it("falls back to the generic amount + debited + a/c XX1234 format", () => {
    const parsed = parseAlertEmail(GENERIC_ALERT);
    expect(parsed?.bank).toBe("generic");
    expect(parsed?.txn).toMatchObject({
      date: "2026-12-08",
      amountPaise: 9_900,
      accountHint: "3456",
      reference: "12345678",
      type: "expense",
    });
    expect(parsed?.txn.narration).toContain("SYNTHETIC SHOP");
  });

  it("credits money when the email says credited or received", () => {
    expect(detectAlertType("Rs. 25,000.00 credited to a/c XX1234")).toBe("income");
    expect(detectAlertType("Amount received from SYNTHETIC LABS")).toBe("income");
    expect(detectAlertType("Rs. 450.00 debited from a/c XX1234")).toBe("expense");
    expect(detectAlertType("Rs. 450.00 spent on your card")).toBe("expense");
  });

  it("returns null for alert-like emails that cannot be read", () => {
    expect(parseAlertEmail(UNREADABLE_ALERT)).toBeNull();
  });

  it("falls back to the email date when the body has no date", () => {
    expect(
      parseAlertDate(
        "Rs. 10.00 debited from a/c XX1234",
        "2026-12-11",
      ),
    ).toBe("2026-12-11");
  });

  it("handles common date, amount, account and sender formats", () => {
    expect(parseAlertDate("on 09/12/2026", "2026-01-01")).toBe("2026-12-09");
    expect(parseAlertDate("on 09-Dec-26", "2026-01-01")).toBe("2026-12-09");
    expect(parseAlertDate("on Dec 09, 2026", "2026-01-01")).toBe("2026-12-09");
    expect(parseAlertDate("on 2026-12-09", "2026-01-01")).toBe("2026-12-09");
    expect(parseAmountPaise("Rs. 1,299.50 and Rs. 500")).toBe(129_950);
    expect(parseAmountPaise("INR 750.00")).toBe(75_000);
    expect(parseAmountPaise("no amount here")).toBeNull();
    expect(extractAccountHint("Account No : 50100XXXXX4321")).toBe("4321");
    expect(extractAccountHint("Credit Card ending 5678")).toBe("5678");
    expect(extractAccountHint("a/c XX2468")).toBe("2468");
    expect(extractAlertReference("Ref No: AB123456")).toBe("AB123456");
    expect(extractAlertReference("UPI/P2M/123456789012/shop@ybl")).toBe("123456789012");
    expect(detectAlertBank("sbiatm@sbi.co.in", "Alert", "")).toBe("sbi");
    expect(detectAlertBank("hello@example.test", "Axis Bank alert", "")).toBe("axis");
  });
});

describe("Gmail alert query", () => {
  it("builds a query from senders, keywords and the last sync time", () => {
    const query = buildAlertSearchQuery({
      senders: ["alerts@hdfcbank.net", "alerts@kotak.com"],
      lastSyncAt: "2026-12-01T10:00:00.000Z",
      now: new Date("2026-12-02T10:00:00.000Z"),
    });
    expect(query).toContain("from:alerts@hdfcbank.net OR from:alerts@kotak.com");
    expect(query).toContain("debited");
    expect(query).toContain("credited");
    expect(query).toContain("spent");
    expect(query).toContain("withdrawn");
    expect(query).toContain("UPI");
    expect(query).toContain(
      `after:${Math.floor((Date.parse("2026-12-01T10:00:00.000Z") - 1000) / 1000)}`,
    );
  });

  it("uses the last 24 hours on the first sync and ignores invalid senders", () => {
    const now = new Date("2026-12-02T10:00:00.000Z");
    const query = buildAlertSearchQuery({
      senders: [" Alerts@HDFCBank.net ", "not an email", "alerts@hdfcbank.net"],
      now,
    });
    expect(query).toContain("(from:alerts@hdfcbank.net)");
    expect(query).not.toContain("not an email");
    expect(query).toContain(`after:${Math.floor((now.getTime() - 86_400_000) / 1000)}`);
    expect(buildAlertSearchQuery({ senders: ["bad"], now })).toBeNull();
  });

  it("normalizes sender lists and falls back to defaults", () => {
    expect(normalizeSenderList(["A@b.com", "a@b.com", "nope"])).toEqual(["a@b.com"]);
    expect(resolveAlertSenders(undefined)).toEqual(DEFAULT_ALERT_SENDERS);
    expect(resolveAlertSenders([])).toEqual(DEFAULT_ALERT_SENDERS);
    expect(resolveAlertSenders(["custom@example.test"])).toEqual(["custom@example.test"]);
  });
});
