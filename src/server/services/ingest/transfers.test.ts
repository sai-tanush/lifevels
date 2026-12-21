import { describe, expect, it } from "vitest";
import { detectTransfer, type TransferAccount } from "./transfers";

const ACCOUNTS: TransferAccount[] = [
  { id: "hdfc", name: "HDFC Savings", type: "savings", last4: "4321" },
  { id: "sbi", name: "SBI Savings", type: "savings", last4: "9876" },
  { id: "card", name: "Synthetic Card", type: "credit_card", last4: "5555" },
  { id: "wallet", name: "Synthetic Wallet", type: "wallet", last4: null },
  { id: "old", name: "Old Account", type: "savings", last4: "1111", archived: true },
];

function detect(narration: string, accountId = "hdfc") {
  return detectTransfer({ narration, type: "expense" }, { accountId, accounts: ACCOUNTS });
}

describe("detectTransfer", () => {
  it("ignores ordinary merchant spending", () => {
    expect(detect("UPI-SWIGGY-swiggy@icici-1234567890")).toMatchObject({
      candidate: false,
      reason: null,
      otherAccountId: null,
    });
    expect(detect("POS 4321 AMAZON")).toMatchObject({ candidate: false });
    expect(detect("UPI-SWIGGY-swiggy@icici", "sbi")).toMatchObject({ candidate: false });
  });

  it("spots own-account moves by another account's last4 or name", () => {
    expect(detect("IMPS-SELF TRANSFER TO 9876-REF7788")).toMatchObject({
      candidate: true,
      reason: "other_account",
      otherAccountId: "sbi",
    });
    expect(detect("NEFT-TO SBI SAVINGS-REF1")).toMatchObject({
      candidate: true,
      reason: "other_account",
      otherAccountId: "sbi",
    });
    expect(detect("UPI-TO SYNTHETIC WALLET-123")).toMatchObject({
      candidate: true,
      reason: "other_account",
      otherAccountId: "wallet",
    });
    expect(detect("IMPS TO 1111")).toMatchObject({ candidate: false });
  });

  it("does not treat the POS card tail as another account", () => {
    expect(detect("POS 4321 AMAZON", "sbi")).toMatchObject({ candidate: false });
  });

  it("spots credit-card bill payments", () => {
    expect(detect("UPI-CREDIT CARD PAYMENT-cardpay-REF5566")).toMatchObject({
      candidate: true,
      reason: "card_bill",
      otherAccountId: "card",
    });
    expect(detect("BILLDESK 5555 PAYMENT")).toMatchObject({
      candidate: true,
      reason: "card_bill",
      otherAccountId: "card",
    });
    expect(detect("BILLDESK 9999 PAYMENT")).toMatchObject({ candidate: false });
  });

  it("flags SELF transfers without guessing another account", () => {
    expect(detect("UPI-SELF-self@ybl-1122334455")).toMatchObject({
      candidate: true,
      reason: "self",
      otherAccountId: null,
    });
    expect(detect("IMPS SELF TRANSFER REF123")).toMatchObject({
      candidate: true,
      reason: "self",
      otherAccountId: null,
    });
  });

  it("ignores the account itself and archived accounts", () => {
    expect(detect("IMPS TO 4321", "sbi")).toMatchObject({
      candidate: true,
      reason: "other_account",
      otherAccountId: "hdfc",
    });
    expect(detect("TRANSFER TO OLD ACCOUNT", "hdfc")).toMatchObject({ candidate: false });
  });
});
