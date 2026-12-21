"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/lifeos/empty-state";
import { areaColorVar } from "@/lib/area-colors";
import { isValidISODate } from "@/lib/dates";
import { resolveIcon } from "@/lib/icons";
import { formatINR } from "@/lib/money";
import { importTransactionsAction } from "@/app/(lifeos)/finance/actions";
import type { CategoryOption, FinType } from "./types";

type Mapping = {
  dateCol: number;
  descCol: number;
  amountCol: number;
  debitCol: number;
  creditCol: number;
};

type PreviewRow = {
  key: number;
  date: string;
  note: string;
  amountPaise: number;
  type: FinType;
  category: CategoryOption | null;
  valid: boolean;
  reason?: string;
};

const KEYWORD_RULES: Array<{ keywords: string[]; name: string; type: FinType }> = [
  { name: "Rent", type: "expense", keywords: ["rent", "landlord"] },
  {
    name: "Food",
    type: "expense",
    keywords: [
      "swiggy",
      "zomato",
      "restaurant",
      "cafe",
      "coffee",
      "starbucks",
      "dominos",
      "eatsure",
      "dining",
      "bakery",
      "food",
    ],
  },
  {
    name: "Groceries",
    type: "expense",
    keywords: [
      "grocery",
      "groceries",
      "blinkit",
      "zepto",
      "bigbasket",
      "instamart",
      "dmart",
      "supermarket",
      "vegetables",
      "milk",
    ],
  },
  {
    name: "Transport",
    type: "expense",
    keywords: [
      "uber",
      "ola",
      "rapido",
      "metro",
      "petrol",
      "fuel",
      "diesel",
      "cab",
      "auto",
      "fastag",
      "parking",
      "toll",
    ],
  },
  {
    name: "Shopping",
    type: "expense",
    keywords: ["amazon", "flipkart", "myntra", "ajio", "meesho", "nykaa", "shopping", "mall"],
  },
  {
    name: "Bills & Utilities",
    type: "expense",
    keywords: [
      "electricity",
      "water",
      "broadband",
      "wifi",
      "jio",
      "airtel",
      "vodafone",
      "recharge",
      "gas",
      "bill",
      "utility",
      "dth",
      "postpaid",
    ],
  },
  {
    name: "Subscriptions",
    type: "expense",
    keywords: [
      "netflix",
      "spotify",
      "prime",
      "hotstar",
      "youtube",
      "subscription",
      "icloud",
      "google one",
    ],
  },
  {
    name: "Health",
    type: "expense",
    keywords: [
      "pharmacy",
      "hospital",
      "clinic",
      "doctor",
      "medical",
      "medicine",
      "lab",
      "diagnostic",
      "apollo",
      "1mg",
      "gym",
    ],
  },
  {
    name: "Education",
    type: "expense",
    keywords: ["course", "udemy", "coursera", "tuition", "school", "college", "exam", "book"],
  },
  {
    name: "Travel",
    type: "expense",
    keywords: [
      "flight",
      "airline",
      "indigo",
      "hotel",
      "irctc",
      "train",
      "travel",
      "makemytrip",
      "goibibo",
      "booking",
    ],
  },
  {
    name: "Entertainment",
    type: "expense",
    keywords: ["movie", "cinema", "bookmyshow", "concert", "game", "playstation", "event"],
  },
  {
    name: "Investments/SIP",
    type: "expense",
    keywords: [
      "sip",
      "mutual fund",
      "zerodha",
      "groww",
      "upstox",
      "nps",
      "ppf",
      "stock",
      "invest",
      "demat",
      "etf",
    ],
  },
  { name: "Gifts", type: "expense", keywords: ["gift", "donation", "charity"] },
  { name: "Salary", type: "income", keywords: ["salary", "payroll", "stipend"] },
  { name: "Freelance", type: "income", keywords: ["freelance", "upwork", "fiverr", "invoice", "client"] },
  { name: "Interest", type: "income", keywords: ["interest", "dividend", "int credit"] },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function guessCategory(
  note: string,
  type: FinType,
  categories: CategoryOption[],
): CategoryOption | null {
  const text = note.toLowerCase();
  if (text) {
    for (const rule of KEYWORD_RULES) {
      if (rule.type !== type) continue;
      const match = rule.keywords.some((keyword) =>
        new RegExp(`\\b${escapeRegExp(keyword)}\\b`).test(text),
      );
      if (!match) continue;
      const category = categories.find(
        (candidate) => candidate.type === type && candidate.name.toLowerCase() === rule.name.toLowerCase(),
      );
      if (category) return category;
    }
    for (const category of categories) {
      if (category.type !== type) continue;
      if (new RegExp(`\\b${escapeRegExp(category.name.toLowerCase())}\\b`).test(text)) {
        return category;
      }
    }
  }
  return (
    categories.find(
      (category) => category.type === type && category.name.toLowerCase() === "other",
    ) ?? null
  );
}

function parseCsv(text: string): string[][] {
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
      // ignore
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

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function parseDateCell(raw: string): string | null {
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

/** Signed rupee amount, or null when the cell is not numeric. */
function parseSignedAmount(raw: string): number | null {
  let value = raw.trim();
  if (!value) return null;
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1);
  }
  value = value.replace(/(?:₹|rs\.?|inr)/gi, "").replace(/[,\s]/g, "");
  if (value.startsWith("-")) {
    negative = !negative;
    value = value.slice(1);
  } else if (value.startsWith("+")) {
    value = value.slice(1);
  }
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return negative ? -amount : amount;
}

function guessMapping(headers: string[]): Mapping {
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

function MappingSelect({
  id,
  label,
  headers,
  value,
  onChange,
  allowNone,
}: {
  id: string;
  label: string;
  headers: string[];
  value: number;
  onChange: (value: number) => void;
  allowNone?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        value={String(value)}
        onChange={(event) => onChange(Number(event.target.value))}
        className="text-[13px]"
      >
        {allowNone ? <option value="-1">None</option> : null}
        {headers.map((header, index) => (
          <option key={`${header}-${index}`} value={String(index)}>
            {header || `Column ${index + 1}`}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

export function ImportWizard({
  categories,
  accounts,
}: {
  categories: CategoryOption[];
  accounts: { id: string; name: string }[];
}) {
  const [accountId, setAccountId] = React.useState<string>(() => accounts[0]?.id ?? "");
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [headers, setHeaders] = React.useState<string[]>([]);
  const [rawRows, setRawRows] = React.useState<string[][]>([]);
  const [mapping, setMapping] = React.useState<Mapping | null>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importResult, setImportResult] = React.useState<number | null>(null);
  const [pending, setPending] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const preview = React.useMemo<PreviewRow[]>(() => {
    if (!mapping) return [];
    const inRange = (index: number) => index >= 0 && index < headers.length;
    const hasAmount = inRange(mapping.amountCol);
    const hasDebit = inRange(mapping.debitCol);
    const hasCredit = inRange(mapping.creditCol);
    const rows: PreviewRow[] = [];
    rawRows.forEach((cells, index) => {
      const date = inRange(mapping.dateCol) ? parseDateCell(cells[mapping.dateCol] ?? "") : null;
      const note = inRange(mapping.descCol) ? (cells[mapping.descCol] ?? "").trim() : "";
      let type: FinType | null = null;
      let rupees = 0;

      if (hasAmount) {
        const signed = parseSignedAmount(cells[mapping.amountCol] ?? "");
        if (signed !== null && signed !== 0) {
          type = signed < 0 ? "expense" : "income";
          rupees = Math.abs(signed);
        }
      }
      if (type === null && (hasDebit || hasCredit)) {
        const debit = hasDebit ? parseSignedAmount(cells[mapping.debitCol] ?? "") : null;
        const credit = hasCredit ? parseSignedAmount(cells[mapping.creditCol] ?? "") : null;
        if (debit !== null && debit !== 0) {
          type = "expense";
          rupees = Math.abs(debit);
        } else if (credit !== null && credit !== 0) {
          type = "income";
          rupees = Math.abs(credit);
        }
      }

      if (!date) {
        rows.push({
          key: index,
          date: "",
          note,
          amountPaise: 0,
          type: type ?? "expense",
          category: null,
          valid: false,
          reason: "Unrecognised date",
        });
        return;
      }
      if (type === null || rupees <= 0) {
        rows.push({
          key: index,
          date,
          note,
          amountPaise: 0,
          type: "expense",
          category: null,
          valid: false,
          reason: "No valid amount",
        });
        return;
      }
      const amountPaise = Math.round(rupees * 100);
      rows.push({
        key: index,
        date,
        note,
        amountPaise,
        type,
        category: guessCategory(note, type, categories),
        valid: true,
      });
    });
    return rows;
  }, [mapping, rawRows, headers, categories]);

  const validRows = preview.filter((row) => row.valid);
  const invalidCount = preview.length - validRows.length;
  const canImport = validRows.length > 0 && !pending;

  async function handleFile(file: File | null) {
    setFileError(null);
    setImportError(null);
    setImportResult(null);
    if (!file) return;
    const isCsv =
      file.name.toLowerCase().endsWith(".csv") ||
      ["text/csv", "application/csv", "application/vnd.ms-excel"].includes(file.type);
    if (!isCsv) {
      setFileError("Choose a .csv file exported from your bank or card.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError("File is larger than 5 MB. Split it into smaller statements.");
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseCsv(text);
      if (parsed.length < 2) {
        setFileError("Need a header row and at least one transaction row.");
        return;
      }
      const [headerRow, ...dataRows] = parsed;
      setFileName(file.name);
      setHeaders(headerRow.map((cell) => cell.trim()));
      setRawRows(dataRows);
      setMapping(guessMapping(headerRow));
    } catch {
      setFileError("Could not read that file. Export as CSV and try again.");
    }
  }

  function reset() {
    setFileName(null);
    setHeaders([]);
    setRawRows([]);
    setMapping(null);
    setFileError(null);
    setImportError(null);
    setImportResult(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleImport() {
    if (!canImport) return;
    setPending(true);
    setImportError(null);
    const payload = validRows.slice(0, 3000).map((row) => ({
      date: row.date,
      note: row.note.slice(0, 200),
      amountPaise: row.amountPaise,
      type: row.type,
      categoryId: row.category?.id ?? null,
      accountId: accountId || null,
    }));
    const result = await importTransactionsAction(payload);
    setPending(false);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    setImportResult(result.data?.imported ?? payload.length);
  }

  const mappingReady =
    mapping &&
    mapping.dateCol >= 0 &&
    (mapping.amountCol >= 0 || mapping.debitCol >= 0 || mapping.creditCol >= 0);
  const selectedAccountName = accounts.find((account) => account.id === accountId)?.name;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle md:h-9">
            <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Choose CSV file
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
            />
          </label>
          {fileName ? (
            <span className="flex min-w-0 items-center gap-2 text-[13px] text-text-muted">
              <FileSpreadsheet className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{fileName}</span>
              <button
                type="button"
                onClick={reset}
                aria-label="Remove file"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </span>
          ) : (
            <span className="text-[12px] text-text-muted">
              Bank or card statement CSV, up to 5 MB.
            </span>
          )}
        </div>
        <p className="max-w-[620px] text-[12px] text-text-muted">
          A single amount column uses signs: negative amounts are expenses, positive are income.
          Debit and credit columns also work. Dates can be YYYY-MM-DD, DD/MM/YYYY or DD-MM-YYYY.
        </p>
        {fileError ? (
          <p role="alert" className="text-[12px] text-danger">
            {fileError}
          </p>
        ) : null}
      </div>

      {mapping && headers.length > 0 ? (
        <>
          <div>
            <h2 className="mb-3 text-[13px] font-semibold text-text">Map columns</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <MappingSelect
                id="map-date"
                label="Date"
                headers={headers}
                value={mapping.dateCol}
                onChange={(value) => setMapping({ ...mapping, dateCol: value })}
              />
              <MappingSelect
                id="map-desc"
                label="Description"
                headers={headers}
                value={mapping.descCol}
                onChange={(value) => setMapping({ ...mapping, descCol: value })}
                allowNone
              />
              <MappingSelect
                id="map-amount"
                label="Amount"
                headers={headers}
                value={mapping.amountCol}
                onChange={(value) => setMapping({ ...mapping, amountCol: value })}
                allowNone
              />
              <MappingSelect
                id="map-debit"
                label="Debit"
                headers={headers}
                value={mapping.debitCol}
                onChange={(value) => setMapping({ ...mapping, debitCol: value })}
                allowNone
              />
              <MappingSelect
                id="map-credit"
                label="Credit"
                headers={headers}
                value={mapping.creditCol}
                onChange={(value) => setMapping({ ...mapping, creditCol: value })}
                allowNone
              />
            </div>
          </div>

          <div className="max-w-[260px] space-y-1.5">
            <Label htmlFor="import-account">Account</Label>
            <NativeSelect
              id="import-account"
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
              disabled={pending || accounts.length === 0}
            >
              {accounts.length === 0 ? <option value="">No accounts yet</option> : null}
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </NativeSelect>
            <p className="text-[12px] text-text-muted">Applied to all imported rows.</p>
          </div>

          <div>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-[13px] font-semibold text-text">Preview</h2>
              <p className="text-[12px] tabular-nums text-text-muted">
                {mappingReady ? (
                  <>
                    <span className="text-text">{validRows.length}</span> of {rawRows.length} rows ready
                    {invalidCount > 0 ? ` · ${invalidCount} skipped` : ""}
                  </>
                ) : (
                  "Choose a date column and an amount, debit or credit column."
                )}
              </p>
            </div>

            {!mappingReady ? null : preview.length === 0 ? (
              <EmptyState title="No rows found in this file." />
            ) : (
              <div>
                <ul className="divide-y divide-border border-y border-border">
                  {preview.slice(0, 30).map((row) => {
                    const Icon = row.category ? resolveIcon(row.category.icon) : null;
                    return (
                      <li
                        key={row.key}
                        className={
                          row.valid
                            ? "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-2.5 text-[13px] md:grid-cols-[92px_minmax(0,1fr)_150px_80px_110px] md:items-center"
                            : "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-2.5 text-[13px] text-text-muted md:grid-cols-[92px_minmax(0,1fr)_150px_80px_110px] md:items-center"
                        }
                      >
                        <span className="order-2 text-[12px] tabular-nums text-text-muted md:order-none">
                          {row.date || "—"}
                        </span>
                        <span className="min-w-0 truncate md:order-none">
                          {row.note || <span className="text-text-muted">No description</span>}
                          {!row.valid ? (
                            <span className="ml-2 text-[12px] text-danger md:hidden">
                              {row.reason}
                            </span>
                          ) : null}
                        </span>
                        <span className="order-3 flex min-w-0 items-center gap-1.5 text-[12px] text-text-muted md:order-none">
                          {row.valid && row.category && Icon ? (
                            <>
                              <Icon
                                className="h-3.5 w-3.5 shrink-0"
                                strokeWidth={1.75}
                                style={{ color: areaColorVar(row.category.color) }}
                                aria-hidden="true"
                              />
                              <span className="truncate">{row.category.name}</span>
                            </>
                          ) : row.valid ? (
                            "Uncategorized"
                          ) : (
                            <span className="hidden text-danger md:inline">{row.reason}</span>
                          )}
                        </span>
                        <span className="order-4 text-[12px] text-text-muted md:order-none">
                          {row.valid ? (row.type === "income" ? "Income" : "Expense") : ""}
                        </span>
                        <span
                          className={
                            !row.valid
                              ? "order-5 text-right text-[12px] text-text-muted md:order-none"
                              : row.type === "income"
                                ? "order-5 text-right text-[13px] font-medium tabular-nums text-success md:order-none"
                                : "order-5 text-right text-[13px] font-medium tabular-nums text-text md:order-none"
                          }
                        >
                          {row.valid
                            ? `${row.type === "income" ? "+" : "−"}${formatINR(row.amountPaise)}`
                            : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {preview.length > 30 ? (
                  <p className="mt-2 text-[12px] text-text-muted">
                    Showing first 30 of {preview.length} rows.
                  </p>
                ) : null}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={handleImport} disabled={!canImport}>
              {pending
                ? "Importing…"
                : `Import ${Math.min(validRows.length, 3000)} transaction${validRows.length === 1 ? "" : "s"}`}
            </Button>
            {validRows.length > 3000 ? (
              <span className="text-[12px] text-text-muted">Only the first 3000 rows are imported.</span>
            ) : null}
            {importError ? (
              <span role="alert" className="text-[12px] text-danger">
                {importError}
              </span>
            ) : null}
          </div>
        </>
      ) : null}

      {importResult !== null ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-bg-subtle px-4 py-3 text-[13px]"
        >
          <span className="inline-flex items-center gap-2 text-text">
            <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden="true" />
            Imported {importResult} transaction{importResult === 1 ? "" : "s"} into{" "}
            {selectedAccountName ?? "Bank"} account.
          </span>
          <Link
            href="/finance/transactions?month=all"
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            View transactions
          </Link>
        </div>
      ) : null}
    </div>
  );
}
