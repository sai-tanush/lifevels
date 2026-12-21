import type { CasScheme, CasStatement, CasTransaction } from "./types";

export function normalizeSchemeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeFolioForImport(folio: string | null): string {
  if (!folio) return "";
  return folio.trim().replace(/\s+/g, " ").replace(/\s*\/\s*/g, "/");
}

export function casTransactionDirection(
  type: CasTransaction["type"],
): "in" | "out" | null {
  if (type === "purchase" || type === "sip" || type === "switch_in") return "in";
  if (type === "redemption" || type === "switch_out") return "out";
  return null;
}

/** Uses the statement amount; falls back to units × NAV when the amount cell was blank. */
export function casTransactionAmountPaise(transaction: CasTransaction): number {
  if (transaction.amountPaise > 0) return transaction.amountPaise;
  if (transaction.units > 0 && transaction.nav != null && transaction.nav > 0) {
    return Math.round(transaction.units * transaction.nav * 100);
  }
  return 0;
}

/** Dedup key is folio + date + amount + units, as specified for CAS imports. */
export function casImportKey(
  folio: string | null,
  transaction: Pick<CasTransaction, "date" | "units"> & { amountPaise: number },
): string {
  const normalizedFolio = normalizeFolioForImport(folio);
  const unitsKey = Math.round(transaction.units * 10000);
  return `cas:${encodeURIComponent(normalizedFolio)}:${transaction.date}:${transaction.amountPaise}:${unitsKey}`;
}

export function casValuationValuePaise(scheme: CasScheme): number | null {
  if (scheme.units > 0 && scheme.nav != null && scheme.nav > 0) {
    return Math.round(scheme.units * scheme.nav * 100);
  }
  if (scheme.units === 0 && scheme.nav != null && scheme.nav > 0) return 0;
  return scheme.valuePaise;
}

export function casValuationDate(statement: CasStatement, scheme: CasScheme): string | null {
  return statement.statementDate ?? scheme.valuationDate;
}

export type CasHoldingMatchCandidate = {
  id: string;
  name: string;
  type: string;
  platform: string | null;
  amfiCode: string | null;
};

export function matchCasHolding(
  scheme: CasScheme,
  holdings: CasHoldingMatchCandidate[],
): CasHoldingMatchCandidate | null {
  const mutualFunds = holdings.filter((holding) => holding.type === "mutual_fund");
  if (scheme.amfiCode) {
    const byCode = mutualFunds.find((holding) => holding.amfiCode === scheme.amfiCode);
    if (byCode) return byCode;
  }
  const key = normalizeSchemeName(scheme.name);
  return mutualFunds.find((holding) => normalizeSchemeName(holding.name) === key) ?? null;
}

export type CasPreviewTransaction = {
  type: CasTransaction["type"];
  description: string;
  date: string;
  amountPaise: number;
  units: number;
  nav: number | null;
  direction: "in" | "out";
  dedupKey: string;
  duplicate: boolean;
};

export type CasPreviewScheme = {
  key: string;
  name: string;
  folio: string | null;
  amc: string | null;
  isin: string | null;
  amfiCode: string | null;
  units: number;
  nav: number | null;
  valuePaise: number | null;
  valuationDate: string | null;
  match: { status: "new" } | { status: "matched"; holdingId: string; holdingName: string };
  transactions: CasPreviewTransaction[];
};

export type CasPreview = {
  statementDate: string | null;
  unreadableLines: number;
  schemes: CasPreviewScheme[];
  totals: {
    newSchemes: number;
    matchedSchemes: number;
    transactionsToAdd: number;
    duplicatesSkipped: number;
    unreadableLines: number;
  };
};

/** Builds the preview shown before saving, without touching the database. */
export function buildCasPreview(
  statement: CasStatement,
  holdings: CasHoldingMatchCandidate[],
  existingImportKeys: Iterable<string> = [],
): CasPreview {
  const seenKeys = new Set(existingImportKeys);
  const schemes: CasPreviewScheme[] = [];
  let newSchemes = 0;
  let matchedSchemes = 0;
  let transactionsToAdd = 0;
  let duplicatesSkipped = 0;

  statement.schemes.forEach((scheme, index) => {
    const match = matchCasHolding(scheme, holdings);
    if (match) matchedSchemes += 1;
    else newSchemes += 1;

    const transactions: CasPreviewTransaction[] = [];
    for (const transaction of scheme.transactions) {
      const direction = casTransactionDirection(transaction.type);
      if (!direction) continue;
      const amountPaise = casTransactionAmountPaise(transaction);
      if (amountPaise <= 0) continue;
      const dedupKey = casImportKey(scheme.folio, { ...transaction, amountPaise });
      const duplicate = seenKeys.has(dedupKey);
      if (duplicate) duplicatesSkipped += 1;
      else {
        seenKeys.add(dedupKey);
        transactionsToAdd += 1;
      }
      transactions.push({
        type: transaction.type,
        description: transaction.description,
        date: transaction.date,
        amountPaise,
        units: transaction.units,
        nav: transaction.nav,
        direction,
        dedupKey,
        duplicate,
      });
    }

    schemes.push({
      key: `${index}-${scheme.isin ?? scheme.amfiCode ?? scheme.name}`,
      name: scheme.name,
      folio: scheme.folio,
      amc: scheme.amc,
      isin: scheme.isin,
      amfiCode: scheme.amfiCode,
      units: scheme.units,
      nav: scheme.nav,
      valuePaise: casValuationValuePaise(scheme),
      valuationDate: casValuationDate(statement, scheme),
      match: match
        ? { status: "matched", holdingId: match.id, holdingName: match.name }
        : { status: "new" },
      transactions,
    });
  });

  return {
    statementDate: statement.statementDate,
    unreadableLines: statement.unreadableLines,
    schemes,
    totals: {
      newSchemes,
      matchedSchemes,
      transactionsToAdd,
      duplicatesSkipped,
      unreadableLines: statement.unreadableLines,
    },
  };
}

export type CasImportResult = {
  newHoldings: number;
  matchedHoldings: number;
  addedTransactions: number;
  duplicatesSkipped: number;
  valuationsUpdated: number;
  unreadableLines: number;
};
