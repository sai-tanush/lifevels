export type IngestedTxn = {
  date: string;
  amountPaise: number;
  type: "income" | "expense";
  narration: string;
  reference?: string;
  accountHint?: string;
  balancePaise?: number;
    reconciled?: boolean;
};

export type ImportStatus = "new" | "duplicate" | "possible_duplicate";

export type TransferCandidate = {
  candidate: boolean;
  reason: "other_account" | "card_bill" | "self" | null;
  otherAccountId: string | null;
};

export type ImportPreviewRow = {
  index: number;
  date: string;
  narration: string;
  merchant: string | null;
  amountPaise: number;
  type: "income" | "expense";
  categoryId: string | null;
  reference: string | null;
  balancePaise: number | null;
  importKey: string;
  status: ImportStatus;
  transfer: TransferCandidate | null;
  reconciled: boolean;
};

export type ImportPreviewSummary = {
  newCount: number;
  duplicateCount: number;
  possibleDuplicateCount: number;
  transferCount: number;
  unreadableCount: number;
};

export type ImportBalanceCheck = {
  statementClosingPaise: number | null;
  lifevelsBalancePaise: number | null;
  asOf: string | null;
  matches: boolean | null;
};

export type ImportPreview = {
  accountId: string | null;
  accountName: string;
  accountLast4: string | null;
  bank: string | null;
  bankName: string | null;
  from: string | null;
  to: string | null;
  openingPaise: number | null;
  closingPaise: number | null;
  unreadable: number;
  rows: ImportPreviewRow[];
  summary: ImportPreviewSummary;
  balance: ImportBalanceCheck;
};

export type ImportCommitRow = {
  date: string;
  narration: string;
  amountPaise: number;
  type: "income" | "expense";
  categoryId: string | null;
  importKey: string;
  mode: "transaction" | "transfer";
  otherAccountId: string | null;
};

export type ImportCommitResult = {
  importedTransactions: number;
  importedTransfers: number;
  duplicatesSkipped: number;
  accountBalancePaise: number | null;
};
