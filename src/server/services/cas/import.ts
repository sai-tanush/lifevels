import { randomUUID } from "node:crypto";
import { eq, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { finTransfers, invHoldings, invValuations, settings } from "@/server/db/schema";
import { casUnitsKey } from "./nav";
import {
  buildCasPreview,
  casImportKey,
  casTransactionAmountPaise,
  casTransactionDirection,
  casValuationDate,
  casValuationValuePaise,
  matchCasHolding,
  type CasHoldingMatchCandidate,
  type CasImportResult,
  type CasPreview,
} from "./plan";
import type { CasStatement } from "./types";

async function loadHoldingCandidates(): Promise<CasHoldingMatchCandidate[]> {
  const db = await getDb();
  return db
    .select({
      id: invHoldings.id,
      name: invHoldings.name,
      type: invHoldings.type,
      platform: invHoldings.platform,
      amfiCode: invHoldings.amfiCode,
    })
    .from(invHoldings);
}

async function loadImportKeys(): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db
    .select({ key: finTransfers.importKey })
    .from(finTransfers)
    .where(isNotNull(finTransfers.importKey));
  return new Set(rows.map((row) => row.key).filter((key): key is string => Boolean(key)));
}

/** Preview against the current user's database: matched schemes, new transactions and duplicates. */
export async function previewCasStatement(statement: CasStatement): Promise<CasPreview> {
  const [holdings, keys] = await Promise.all([loadHoldingCandidates(), loadImportKeys()]);
  return buildCasPreview(statement, holdings, keys);
}

/**
 * Saves a parsed statement in one database transaction: creates/matches holdings,
 * adds transfers with dedupe keys, upserts the statement-date valuation and stores
 * the scheme units for the optional AMFI NAV refresh. Re-importing adds only new rows.
 */
export async function importCasStatement(statement: CasStatement): Promise<CasImportResult> {
  const db = await getDb();
  const now = new Date();

  return db.transaction((tx) => {
    const holdings: CasHoldingMatchCandidate[] = tx
      .select({
        id: invHoldings.id,
        name: invHoldings.name,
        type: invHoldings.type,
        platform: invHoldings.platform,
        amfiCode: invHoldings.amfiCode,
      })
      .from(invHoldings)
      .all();
    const keyRows = tx
      .select({ key: finTransfers.importKey })
      .from(finTransfers)
      .where(isNotNull(finTransfers.importKey))
      .all();
    const seenKeys = new Set(
      keyRows.map((row) => row.key).filter((key): key is string => Boolean(key)),
    );
    const [maxOrderRow] = tx
      .select({ max: sql<number>`coalesce(max(${invHoldings.sortOrder}), 0)` })
      .from(invHoldings)
      .all();
    let nextSortOrder = Number(maxOrderRow?.max ?? 0);

    let newHoldings = 0;
    let matchedHoldings = 0;
    let addedTransactions = 0;
    let duplicatesSkipped = 0;
    let valuationsUpdated = 0;

    for (const scheme of statement.schemes) {
      let holding = matchCasHolding(scheme, holdings);
      let holdingId: string;

      if (holding) {
        matchedHoldings += 1;
        holdingId = holding.id;
        if (scheme.amfiCode && !holding.amfiCode) {
          tx.update(invHoldings)
            .set({ amfiCode: scheme.amfiCode, updatedAt: now })
            .where(eq(invHoldings.id, holdingId))
            .run();
          holding.amfiCode = scheme.amfiCode;
        }
      } else {
        newHoldings += 1;
        nextSortOrder += 1;
        holdingId = randomUUID();
        const transactionDates = scheme.transactions.map((transaction) => transaction.date).sort();
        const startDate = transactionDates[0] ?? null;
        tx.insert(invHoldings)
          .values({
            id: holdingId,
            name: scheme.name,
            type: "mutual_fund",
            platform: scheme.amc,
            startDate,
            note: null,
            amfiCode: scheme.amfiCode,
            archived: false,
            sortOrder: nextSortOrder,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        holding = {
          id: holdingId,
          name: scheme.name,
          type: "mutual_fund",
          platform: scheme.amc,
          amfiCode: scheme.amfiCode,
        };
        holdings.push(holding);
      }

      tx.insert(settings)
        .values({
          key: casUnitsKey(holdingId),
          value: String(scheme.units),
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: String(scheme.units), updatedAt: now },
        })
        .run();

      const valuationDate = casValuationDate(statement, scheme);
      const valuePaise = casValuationValuePaise(scheme);
      if (valuationDate && valuePaise != null) {
        tx.insert(invValuations)
          .values({
            id: randomUUID(),
            holdingId,
            date: valuationDate,
            valuePaise,
            note: "CAS statement",
            createdAt: now,
          })
          .onConflictDoUpdate({
            target: [invValuations.holdingId, invValuations.date],
            set: { valuePaise, note: "CAS statement", createdAt: now },
          })
          .run();
        valuationsUpdated += 1;
      }

      for (const transaction of scheme.transactions) {
        const direction = casTransactionDirection(transaction.type);
        if (!direction) continue;
        const amountPaise = casTransactionAmountPaise(transaction);
        if (amountPaise <= 0) continue;
        const importKey = casImportKey(scheme.folio, { ...transaction, amountPaise });
        if (seenKeys.has(importKey)) {
          duplicatesSkipped += 1;
          continue;
        }
        seenKeys.add(importKey);
        tx.insert(finTransfers)
          .values({
            id: randomUUID(),
            date: transaction.date,
            amountPaise,
            fromAccountId: null,
            fromPocketId: null,
            fromHoldingId: direction === "out" ? holdingId : null,
            toAccountId: null,
            toPocketId: null,
            toHoldingId: direction === "in" ? holdingId : null,
            note: "From statement",
            importKey,
            recurringId: null,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        addedTransactions += 1;
      }
    }

    return {
      newHoldings,
      matchedHoldings,
      addedTransactions,
      duplicatesSkipped,
      valuationsUpdated,
      unreadableLines: statement.unreadableLines,
    };
  });
}
