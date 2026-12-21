import type { IngestedTxn } from "@/server/services/ingest/types";

export const BANK_IDS = ["hdfc", "sbi", "icici", "axis", "kotak", "generic"] as const;
export type BankId = (typeof BANK_IDS)[number];

export const BANK_NAMES: Record<BankId, string> = {
  hdfc: "HDFC Bank",
  sbi: "State Bank of India",
  icici: "ICICI Bank",
  axis: "Axis Bank",
  kotak: "Kotak Mahindra Bank",
  generic: "Bank statement",
};

export type BankStatement = {
  bank: BankId;
  bankName: string;
  accountTail?: string;
  from: string | null;
  to: string | null;
  openingPaise?: number;
  closingPaise?: number;
  rows: IngestedTxn[];
  unreadable: number;
};
