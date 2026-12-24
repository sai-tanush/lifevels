import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  categorizeRules,
  finAccounts,
  finCategories,
  finTransfers,
  transactions,
} from "@/server/db/schema";
import { getAccountBalance } from "@/server/services/accounts";
import { handleTransactionLogged } from "@/server/services/finance";
import { validateTransferShape } from "@/lib/ledger";
import { buildCategorizeRules, categorize } from "./categorize";
import { assignImportKeys } from "./dedupe";
import { extractMerchant } from "./normalize";
import { detectTransfer } from "./transfers";
import type {
  ImportBalanceCheck,
  ImportCommitResult,
  ImportCommitRow,
  ImportPreview,
  ImportPreviewRow,
  IngestedTxn,
} from "./types";

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

export type PreviewSource = {
  bank?: string | null;
  bankName?: string | null;
  from?: string | null;
  to?: string | null;
  openingPaise?: number | null;
  closingPaise?: number | null;
  unreadable?: number;
};

export async function previewImport(input: {
  accountId: string | null;
  rows: IngestedTxn[];
  source?: PreviewSource;
}): Promise<ImportPreview> {
  const db = await getDb();
  const account = input.accountId
    ? (
        await db
          .select()
          .from(finAccounts)
          .where(eq(finAccounts.id, input.accountId))
          .limit(1)
      )[0]
    : null;
  if (input.accountId && !account) throw new ImportError("That account no longer exists.");

  const [categories, userRules, accounts, txKeyRows, transferKeyRows, manualRows] =
    await Promise.all([
      db
        .select({ id: finCategories.id, name: finCategories.name, type: finCategories.type })
        .from(finCategories),
      db.select().from(categorizeRules),
      db
        .select({
          id: finAccounts.id,
          name: finAccounts.name,
          type: finAccounts.type,
          last4: finAccounts.last4,
          archived: finAccounts.archived,
        })
        .from(finAccounts),
      db
        .select({ key: transactions.importKey })
        .from(transactions)
        .where(isNotNull(transactions.importKey)),
      db
        .select({ key: finTransfers.importKey })
        .from(finTransfers)
        .where(isNotNull(finTransfers.importKey)),
      input.accountId
        ? db
            .select({
              accountId: transactions.accountId,
              date: transactions.date,
              amountPaise: transactions.amountPaise,
              type: transactions.type,
            })
            .from(transactions)
            .where(
              and(eq(transactions.accountId, input.accountId), isNull(transactions.importKey)),
            )
        : Promise.resolve([]),
    ]);

  const existingKeys = new Set<string>();
  for (const row of txKeyRows) if (row.key) existingKeys.add(row.key);
  for (const row of transferKeyRows) if (row.key) existingKeys.add(row.key);

  const keyResults = assignImportKeys(
    input.rows.map((row) => ({
      accountId: input.accountId ?? "",
      date: row.date,
      amountPaise: row.amountPaise,
      type: row.type,
      reference: row.reference ?? null,
      narration: row.narration,
    })),
    {
      existingKeys,
      manualTransactions: manualRows.map((row) => ({ ...row, importKey: null })),
    },
  );

  const rules = buildCategorizeRules(categories, userRules);
  const rows: ImportPreviewRow[] = input.rows.map((row, index) => {
    const keyInfo = keyResults[index];
    const transfer = input.accountId
      ? detectTransfer(
          { narration: row.narration, type: row.type, amountPaise: row.amountPaise },
          { accountId: input.accountId, accounts },
        )
      : { candidate: false, reason: null, otherAccountId: null };
    const status = keyInfo.duplicate
      ? "duplicate"
      : keyInfo.possibleDuplicate
        ? "possible_duplicate"
        : "new";
    return {
      index,
      date: row.date,
      narration: row.narration,
      merchant: extractMerchant(row.narration),
      amountPaise: row.amountPaise,
      type: row.type,
      categoryId: categorize(row.narration, rules),
      reference: row.reference ?? null,
      balancePaise: row.balancePaise ?? null,
      importKey: keyInfo.importKey,
      status,
      transfer: transfer.candidate ? transfer : null,
      reconciled: row.reconciled !== false,
    };
  });

  const summary = {
    newCount: 0,
    duplicateCount: 0,
    possibleDuplicateCount: 0,
    transferCount: 0,
    unreadableCount: input.source?.unreadable ?? 0,
  };
  for (const row of rows) {
    if (row.status === "duplicate") summary.duplicateCount += 1;
    else if (row.status === "possible_duplicate") summary.possibleDuplicateCount += 1;
    else if (row.transfer?.candidate) summary.transferCount += 1;
    else summary.newCount += 1;
  }

  const dates = rows.map((row) => row.date).sort();
  const from = input.source?.from ?? dates[0] ?? null;
  const to = input.source?.to ?? dates[dates.length - 1] ?? null;
  const closingPaise = input.source?.closingPaise ?? rows[rows.length - 1]?.balancePaise ?? null;
  const openingPaise = input.source?.openingPaise ?? null;

  const balanceRow = input.accountId
    ? await getAccountBalance(input.accountId, to ?? undefined)
    : null;
  const lifevelsBalancePaise = balanceRow?.balancePaise ?? null;
  const matches =
    closingPaise != null && lifevelsBalancePaise != null
      ? closingPaise === lifevelsBalancePaise
      : null;
  const balance: ImportBalanceCheck = {
    statementClosingPaise: closingPaise,
    lifevelsBalancePaise,
    asOf: to,
    matches,
  };

  return {
    accountId: input.accountId,
    accountName: account?.name ?? "Bank",
    accountLast4: account?.last4 ?? null,
    bank: input.source?.bank ?? null,
    bankName: input.source?.bankName ?? null,
    from,
    to,
    openingPaise,
    closingPaise,
    unreadable: summary.unreadableCount,
    rows,
    summary,
    balance,
  };
}

export async function commitImport(input: {
  accountId: string | null;
  rows: ImportCommitRow[];
}): Promise<ImportCommitResult> {
  const db = await getDb();
  const now = new Date();
  const dates = new Set<string>();

  const result = db.transaction((tx) => {
    const account = input.accountId
      ? tx
          .select()
          .from(finAccounts)
          .where(eq(finAccounts.id, input.accountId))
          .limit(1)
          .all()[0]
      : null;
    if (input.accountId && !account) throw new ImportError("That account no longer exists.");
    const accountName = account?.name ?? "Bank";

    const categoryIds = new Set(
      tx
        .select({ id: finCategories.id })
        .from(finCategories)
        .all()
        .map((row) => row.id),
    );
    const accountIds = new Set(
      tx
        .select({ id: finAccounts.id })
        .from(finAccounts)
        .all()
        .map((row) => row.id),
    );
    const seenKeys = new Set<string>();
    for (const row of tx
      .select({ key: transactions.importKey })
      .from(transactions)
      .where(isNotNull(transactions.importKey))
      .all()) {
      if (row.key) seenKeys.add(row.key);
    }
    for (const row of tx
      .select({ key: finTransfers.importKey })
      .from(finTransfers)
      .where(isNotNull(finTransfers.importKey))
      .all()) {
      if (row.key) seenKeys.add(row.key);
    }

    let importedTransactions = 0;
    let importedTransfers = 0;
    let duplicatesSkipped = 0;

    for (const row of input.rows) {
      if (seenKeys.has(row.importKey)) {
        duplicatesSkipped += 1;
        continue;
      }
      const note = row.narration.trim().slice(0, 200) || null;
      if (row.mode === "transfer") {
        if (!input.accountId) {
          throw new ImportError("Choose an account to import transfers.");
        }
        if (!row.otherAccountId) {
          throw new ImportError("Choose the other account for each transfer.");
        }
        if (row.otherAccountId === input.accountId || !accountIds.has(row.otherAccountId)) {
          throw new ImportError("That account for a transfer no longer exists.");
        }
        const fromAccountId = row.type === "expense" ? input.accountId : row.otherAccountId;
        const toAccountId = row.type === "expense" ? row.otherAccountId : input.accountId;
        try {
          validateTransferShape(
            {
              date: row.date,
              amountPaise: row.amountPaise,
              fromAccountId,
              fromPocketId: null,
              fromHoldingId: null,
              toAccountId,
              toPocketId: null,
              toHoldingId: null,
              note,
            },
            new Map(),
          );
        } catch (error) {
          throw new ImportError(error instanceof Error ? error.message : "That transfer is not valid.");
        }
        tx.insert(finTransfers)
          .values({
            id: randomUUID(),
            date: row.date,
            amountPaise: row.amountPaise,
            fromAccountId,
            fromPocketId: null,
            fromHoldingId: null,
            toAccountId,
            toPocketId: null,
            toHoldingId: null,
            note,
            importKey: row.importKey,
            recurringId: null,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        seenKeys.add(row.importKey);
        importedTransfers += 1;
        dates.add(row.date);
        continue;
      }

      tx.insert(transactions)
        .values({
          id: randomUUID(),
          date: row.date,
          amountPaise: row.amountPaise,
          type: row.type,
          categoryId: row.categoryId && categoryIds.has(row.categoryId) ? row.categoryId : null,
          account: accountName,
          accountId: input.accountId,
          pocketId: null,
          note,
          recurringId: null,
          importKey: row.importKey,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      seenKeys.add(row.importKey);
      importedTransactions += 1;
      dates.add(row.date);
    }

    return { importedTransactions, importedTransfers, duplicatesSkipped };
  });

  for (const date of [...dates].sort().reverse().slice(0, 3)) {
    try {
      await handleTransactionLogged(date);
    } catch {
    }
  }

  const balance = input.accountId ? await getAccountBalance(input.accountId) : null;
  return {
    ...result,
    accountBalancePaise: balance?.balancePaise ?? null,
  };
}
