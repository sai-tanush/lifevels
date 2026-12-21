import type { IngestedTxn } from "@/server/services/ingest/types";

export type AlertBank = "hdfc" | "sbi" | "icici" | "axis" | "kotak" | "generic";

export type AlertEmailInput = {
  messageId?: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: Date;
};

export type ParsedAlert = {
  bank: AlertBank;
  txn: IngestedTxn;
  merchant: string | null;
  vpa: string | null;
};
