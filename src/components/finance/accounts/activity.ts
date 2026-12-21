export type ActivityTransactionInput = {
  id: string;
  date: string;
  amountPaise: number;
  type: "income" | "expense";
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
  accountId: string | null;
  pocketId: string | null;
  note: string | null;
  createdAt?: Date | string | number | null;
};

export type ActivityTransferInput = {
  id: string;
  date: string;
  amountPaise: number;
  fromAccountId: string | null;
  fromPocketId: string | null;
  fromHoldingId: string | null;
  toAccountId: string | null;
  toPocketId: string | null;
  toHoldingId: string | null;
  note: string | null;
  recurringId?: string | null;
  createdAt?: Date | string | number | null;
};

export type ActivityItem =
  | {
      kind: "transaction";
      id: string;
      date: string;
      amountPaise: number;
      type: "income" | "expense";
      categoryName: string | null;
      categoryColor: string | null;
      categoryIcon: string | null;
      note: string | null;
      pocketName: string | null;
      sortKey: number;
    }
  | {
      kind: "transfer";
      id: string;
      date: string;
      amountPaise: number;
      direction: "in" | "out" | "internal";
      label: string;
      note: string | null;
      sortKey: number;
    };

function timestampOf(value: Date | string | number | null | undefined): number {
  if (value == null) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function nameFrom(map: Record<string, string> | Map<string, string>, id: string | null): string | null {
  if (!id) return null;
  if (map instanceof Map) return map.get(id) ?? null;
  return map[id] ?? null;
}

function transferLabel(
  transfer: ActivityTransferInput,
  accountId: string,
  names: {
    accountNames: Record<string, string> | Map<string, string>;
    pocketNames: Record<string, string> | Map<string, string>;
    holdingNames: Record<string, string> | Map<string, string>;
  },
): { direction: "in" | "out" | "internal"; label: string } | null {
  const isFrom = transfer.fromAccountId === accountId;
  const isTo = transfer.toAccountId === accountId;
  if (!isFrom && !isTo) return null;

  if (isFrom && isTo) {
    const from = nameFrom(names.pocketNames, transfer.fromPocketId) ?? "Unassigned";
    const to = nameFrom(names.pocketNames, transfer.toPocketId) ?? "Unassigned";
    return { direction: "internal", label: `${from} → ${to}` };
  }

  if (isTo) {
    const source =
      nameFrom(names.holdingNames, transfer.fromHoldingId) ??
      nameFrom(names.accountNames, transfer.fromAccountId) ??
      nameFrom(names.pocketNames, transfer.fromPocketId) ??
      "Outside";
    return { direction: "in", label: `← ${source}` };
  }

  const destination =
    nameFrom(names.holdingNames, transfer.toHoldingId) ??
    nameFrom(names.accountNames, transfer.toAccountId) ??
    nameFrom(names.pocketNames, transfer.toPocketId) ??
    "Outside";
  return { direction: "out", label: `→ ${destination}` };
}

/** Merges an account's transactions and transfers into one newest-first activity list. */
export function mergeAccountActivity({
  accountId,
  transactions,
  transfers,
  accountNames,
  pocketNames,
  holdingNames,
}: {
  accountId: string;
  transactions: ActivityTransactionInput[];
  transfers: ActivityTransferInput[];
  accountNames: Record<string, string> | Map<string, string>;
  pocketNames: Record<string, string> | Map<string, string>;
  holdingNames?: Record<string, string> | Map<string, string>;
}): ActivityItem[] {
  const names = {
    accountNames,
    pocketNames,
    holdingNames: holdingNames ?? new Map<string, string>(),
  };
  const items: ActivityItem[] = [];

  for (const tx of transactions) {
    if (tx.accountId && tx.accountId !== accountId) continue;
    items.push({
      kind: "transaction",
      id: tx.id,
      date: tx.date,
      amountPaise: tx.amountPaise,
      type: tx.type,
      categoryName: tx.categoryName,
      categoryColor: tx.categoryColor,
      categoryIcon: tx.categoryIcon,
      note: tx.note,
      pocketName: nameFrom(pocketNames, tx.pocketId),
      sortKey: timestampOf(tx.createdAt),
    });
  }

  for (const transfer of transfers) {
    const resolved = transferLabel(transfer, accountId, names);
    if (!resolved) continue;
    items.push({
      kind: "transfer",
      id: transfer.id,
      date: transfer.date,
      amountPaise: transfer.amountPaise,
      direction: resolved.direction,
      label: resolved.label,
      note: transfer.note,
      sortKey: timestampOf(transfer.createdAt),
    });
  }

  return items.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      b.sortKey - a.sortKey ||
      a.id.localeCompare(b.id),
  );
}
