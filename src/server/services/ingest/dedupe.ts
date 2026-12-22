import { createHash } from "node:crypto";

export type ImportKeyInput = {
  accountId: string;
  date: string;
  amountPaise: number;
  type: "income" | "expense";
  reference?: string | null;
  narration: string;
};

export type ExistingTxnLike = {
  accountId: string | null;
  date: string;
  amountPaise: number;
  type: "income" | "expense";
  importKey?: string | null;
  narration?: string | null;
  reference?: string | null;
};

export type DedupeResult = {
  importKey: string;
  duplicate: boolean;
  possibleDuplicate: boolean;
};

export function importKey(input: ImportKeyInput): string {
  const reference = input.reference?.trim();
  const basis = reference
    ? `ref:${reference.toUpperCase().replace(/\s+/g, " ")}`
    : `nar:${input.narration.trim().toLowerCase().replace(/\s+/g, " ")}`;
  const payload = [
    input.accountId,
    input.date,
    String(input.amountPaise),
    input.type,
    basis,
  ].join("|");
  return createHash("sha256").update(payload).digest("hex").slice(0, 40);
}

function isManual(txn: ExistingTxnLike): boolean {
  return !txn.importKey;
}

export function assignImportKeys(
  rows: ImportKeyInput[],
  options: {
    existingKeys: Set<string>;
    manualTransactions: ExistingTxnLike[];
  },
): DedupeResult[] {
  const occurrences = new Map<string, number>();
  const manual = options.manualTransactions.filter(isManual);
  return rows.map((row) => {
    const base = importKey(row);
    const count = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, count);
    const key = count === 1 ? base : `${base}-${count}`;
    const duplicate = options.existingKeys.has(key);
    const possibleDuplicate =
      !duplicate &&
      manual.some(
        (txn) =>
          txn.accountId === row.accountId &&
          txn.date === row.date &&
          txn.amountPaise === row.amountPaise &&
          txn.type === row.type,
      );
    return { importKey: key, duplicate, possibleDuplicate };
  });
}
