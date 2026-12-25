import { isValidISODate } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import type { IngestedTxn } from "@/server/services/ingest/types";

export type CsvMapping = {
  dateCol: number;
  descCol: number;
  amountCol: number;
  debitCol: number;
  creditCol: number;
};

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0)
      ? ";"
      : (firstLine.match(/\t/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0)
        ? "\t"
        : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (inQuotes) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else if (char === "\r") {
      continue;
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows
    .map((cells) => cells.map((cell) => cell.trim()))
    .filter((cells) => cells.some((cell) => cell.length > 0));
}

const MONTH_NAMES = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

export function parseDateCell(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const build = (y: number, m: number, d: number) => {
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    return isValidISODate(iso) ? iso : null;
  };

  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\b|T)/.exec(value);
  if (match) return build(Number(match[1]), Number(match[2]), Number(match[3]));

  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(value);
  if (match) {
    let year = Number(match[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const d = Number(match[1]);
    const m = Number(match[2]);
    if (m >= 1 && m <= 12) return build(year, m, d);
    if (d >= 1 && d <= 12) return build(year, d, m);
    return null;
  }

  match = /^(\d{1,2})[\s-]([A-Za-z]{3,})[\s-](\d{2,4})\b/.exec(value);
  if (match) {
    const monthIndex = MONTH_NAMES.indexOf(match[2].slice(0, 3).toLowerCase());
    if (monthIndex >= 0) {
      let year = Number(match[3]);
      if (year < 100) year += 2000;
      return build(year, monthIndex + 1, Number(match[1]));
    }
  }
  return null;
}

function parseSignedPaise(raw: string): number | null {
  let value = raw.trim();
  if (!value) return null;
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1);
  }
  value = value.replace(/(?:₹|rs\.?|inr)/gi, "").trim();
  if (value.startsWith("-")) {
    negative = !negative;
    value = value.slice(1);
  } else if (value.startsWith("+")) {
    value = value.slice(1);
  }
  const parsed = parseAmount(value, { allowZero: true });
  if (!parsed.ok) return null;
  return negative ? -parsed.paise : parsed.paise;
}

export function parseSignedAmount(raw: string): number | null {
  const paise = parseSignedPaise(raw);
  return paise === null ? null : paise / 100;
}

export function guessMapping(headers: string[]): CsvMapping {
  const find = (patterns: RegExp[], taken: number[] = []) =>
    headers.findIndex((header, index) => !taken.includes(index) && patterns.some((p) => p.test(header)));
  const dateCol = find([/date|txn\s*date|transaction\s*date|value\s*date|posting/i]);
  const descCol = find([/description|narration|particular|merchant|details|remarks|note|payee/i]);
  const debitCol = find([/debit|withdraw|dr\b|paid|outflow/i]);
  const creditCol = find([/credit|deposit|cr\b|received|inflow/i]);
  const amountCol = find(
    [/^amount$|amount|value|transaction\s*amount/i],
    [dateCol, descCol, debitCol, creditCol].filter((i) => i >= 0),
  );
  return {
    dateCol: dateCol >= 0 ? dateCol : 0,
    descCol,
    amountCol,
    debitCol,
    creditCol,
  };
}

export function mapCsvRows(
  rawRows: string[][],
  headers: string[],
  mapping: CsvMapping,
): { rows: IngestedTxn[]; invalid: number } {
  const inRange = (index: number) => index >= 0 && index < headers.length;
  const hasAmount = inRange(mapping.amountCol);
  const hasDebit = inRange(mapping.debitCol);
  const hasCredit = inRange(mapping.creditCol);
  const rows: IngestedTxn[] = [];
  let invalid = 0;

  for (const cells of rawRows) {
    const date = inRange(mapping.dateCol) ? parseDateCell(cells[mapping.dateCol] ?? "") : null;
    const narration = inRange(mapping.descCol) ? (cells[mapping.descCol] ?? "").trim() : "";
    let type: "income" | "expense" | null = null;
    let amountPaise = 0;

    if (hasAmount) {
      const signed = parseSignedPaise(cells[mapping.amountCol] ?? "");
      if (signed !== null && signed !== 0) {
        type = signed < 0 ? "expense" : "income";
        amountPaise = Math.abs(signed);
      }
    }
    if (type === null && (hasDebit || hasCredit)) {
      const debit = hasDebit ? parseSignedPaise(cells[mapping.debitCol] ?? "") : null;
      const credit = hasCredit ? parseSignedPaise(cells[mapping.creditCol] ?? "") : null;
      if (debit !== null && debit !== 0) {
        type = "expense";
        amountPaise = Math.abs(debit);
      } else if (credit !== null && credit !== 0) {
        type = "income";
        amountPaise = Math.abs(credit);
      }
    }
    if (!date || type === null || amountPaise <= 0) {
      invalid += 1;
      continue;
    }
    rows.push({
      date,
      narration,
      amountPaise,
      type,
    });
  }
  return { rows, invalid };
}
