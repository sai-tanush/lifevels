"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/lifeos/empty-state";
import type { CategoryOption } from "./types";
import {
  guessMapping,
  mapCsvRows,
  parseCsv,
  type CsvMapping,
} from "./import/csv";
import { StatementPreview, type ImportAccountOption } from "./import/statement-preview";
import type {
  ImportCommitResult,
  ImportCommitRow,
  ImportPreview,
} from "@/server/services/ingest/types";

type PreviewApiResponse =
  | { ok: true; data: { preview: ImportPreview } }
  | { ok: false; error: string };

type CommitApiResponse =
  | { ok: true; data: ImportCommitResult }
  | { ok: false; error: string };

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
  accounts: ImportAccountOption[];
}) {
  const router = useRouter();
  const [accountId, setAccountId] = React.useState<string>(() => accounts[0]?.id ?? "");
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [headers, setHeaders] = React.useState<string[]>([]);
  const [rawRows, setRawRows] = React.useState<string[][]>([]);
  const [mapping, setMapping] = React.useState<CsvMapping | null>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [preview, setPreview] = React.useState<ImportPreview | null>(null);
  const [result, setResult] = React.useState<ImportCommitResult | null>(null);
  const [pending, setPending] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const mapped = React.useMemo(
    () => (mapping ? mapCsvRows(rawRows, headers, mapping) : { rows: [], invalid: 0 }),
    [mapping, rawRows, headers],
  );

  const mappingReady =
    mapping &&
    mapping.dateCol >= 0 &&
    (mapping.amountCol >= 0 || mapping.debitCol >= 0 || mapping.creditCol >= 0);

  React.useEffect(() => {
    if (!mappingReady || !mapping || mapped.rows.length === 0) {
      setPreview(null);
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }
    let cancelled = false;
    setPreview(null);
    setPreviewLoading(true);
    setPreviewError(null);
    fetch("/finance/import/bank/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: accountId || null, rows: mapped.rows }),
    })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as PreviewApiResponse | null;
        if (cancelled) return;
        if (!data?.ok) {
          setPreviewError(
            data && "error" in data ? data.error : "Could not read those rows. Try again.",
          );
          return;
        }
        setPreview(data.data.preview);
      })
      .catch(() => {
        if (!cancelled) setPreviewError("Could not read those rows. Check your connection.");
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, mapped.rows, mapping, mappingReady]);

  async function handleFile(file: File | null) {
    setFileError(null);
    setImportError(null);
    setPreviewError(null);
    setResult(null);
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
    setPreviewError(null);
    setPreview(null);
    setResult(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleConfirm(rows: ImportCommitRow[]) {
    if (pending || !rows.length) return;
    setPending(true);
    setImportError(null);
    try {
      const response = await fetch("/finance/import/bank/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: accountId || null, rows }),
      });
      const data = (await response.json().catch(() => null)) as CommitApiResponse | null;
      if (!data?.ok) {
        setImportError(data && "error" in data ? data.error : "Could not import the transactions.");
        return;
      }
      setResult(data.data);
      router.refresh();
    } catch {
      setImportError("Could not import the transactions. Check your connection.");
    } finally {
      setPending(false);
    }
  }

  const selectedAccountName = accounts.find((account) => account.id === accountId)?.name;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle lg:h-9">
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
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text lg:h-9 lg:w-9"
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
              onChange={(event) => {
                setAccountId(event.target.value);
                setResult(null);
              }}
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
                    <span className="text-text">{mapped.rows.length}</span> of {rawRows.length} rows
                    ready
                    {mapped.invalid > 0 ? ` · ${mapped.invalid} skipped` : ""}
                  </>
                ) : (
                  "Choose a date column and an amount, debit or credit column."
                )}
              </p>
            </div>

            {!mappingReady ? null : mapped.rows.length === 0 ? (
              <EmptyState title="No rows found in this file." />
            ) : previewLoading ? (
              <p className="py-2 text-[13px] text-text-muted">Checking rows…</p>
            ) : previewError ? (
              <p role="alert" className="py-2 text-[12px] text-danger">
                {previewError}
              </p>
            ) : preview ? (
              <StatementPreview
                preview={preview}
                categories={categories}
                accounts={accounts}
                accountId={accountId}
                pending={pending}
                error={importError}
                confirmLabel={(count) =>
                  `Import ${count} transaction${count === 1 ? "" : "s"}`
                }
                onConfirm={handleConfirm}
                onReset={reset}
              />
            ) : null}
          </div>

          {result ? (
            <div
              role="status"
              className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-bg-subtle px-4 py-3 text-[13px]"
            >
              <span className="inline-flex items-center gap-2 text-text">
                <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden="true" />
                Imported {result.importedTransactions} transaction
                {result.importedTransactions === 1 ? "" : "s"} into{" "}
                {selectedAccountName ?? "Bank"} account.
                {result.importedTransfers > 0
                  ? ` ${result.importedTransfers} transfer${result.importedTransfers === 1 ? "" : "s"} added.`
                  : ""}
                {result.duplicatesSkipped > 0
                  ? ` ${result.duplicatesSkipped} duplicate${result.duplicatesSkipped === 1 ? "" : "s"} skipped.`
                  : ""}
              </span>
              <Link
                href="/finance/transactions?month=all"
                className="font-medium text-accent-text underline underline-offset-4 hover:text-accent-hover"
              >
                View transactions
              </Link>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
