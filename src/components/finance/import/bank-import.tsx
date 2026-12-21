"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/lifeos/empty-state";
import { useToast } from "@/components/lifeos/toast";
import { formatINR } from "@/lib/money";
import type { CategoryOption } from "../types";
import { StatementPreview, type ImportAccountOption } from "./statement-preview";
import type {
  ImportCommitResult,
  ImportCommitRow,
  ImportPreview,
} from "@/server/services/ingest/types";

type Step = "upload" | "preview" | "done";

type PreviewApiResponse =
  | { ok: true; data: { preview: ImportPreview } }
  | { ok: false; error: string };

type CommitApiResponse =
  | { ok: true; data: ImportCommitResult }
  | { ok: false; error: string };

const DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return DATE_FORMAT.format(new Date(Date.UTC(year, month - 1, day)));
}

export function BankImport({
  categories,
  accounts,
}: {
  categories: CategoryOption[];
  accounts: ImportAccountOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [step, setStep] = React.useState<Step>("upload");
  const [accountId, setAccountId] = React.useState<string>(() => accounts[0]?.id ?? "");
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [password, setPassword] = React.useState("");
  const [preview, setPreview] = React.useState<ImportPreview | null>(null);
  const [result, setResult] = React.useState<ImportCommitResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  function reset() {
    setStep("upload");
    setFileName(null);
    setFile(null);
    setPassword("");
    setPreview(null);
    setResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleFile(next: File | null) {
    setError(null);
    if (!next) {
      setFile(null);
      setFileName(null);
      return;
    }
    const isPdf = next.type === "application/pdf" || /\.pdf$/i.test(next.name);
    if (!isPdf) {
      setError("Choose a bank statement PDF (.pdf).");
      setFile(null);
      setFileName(null);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (next.size > 10 * 1024 * 1024) {
      setError("PDF is larger than 10 MB. Download a smaller statement and try again.");
      setFile(null);
      setFileName(null);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFile(next);
    setFileName(next.name);
  }

  async function handleRead(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!accountId) {
      setError("Choose an account first.");
      return;
    }
    if (!file) {
      setError("Choose a bank statement PDF first.");
      return;
    }
    setPending(true);
    try {
      const form = new FormData();
      form.set("accountId", accountId);
      form.set("file", file);
      form.set("password", password);
      const response = await fetch("/finance/import/bank/preview", {
        method: "POST",
        body: form,
      });
      const data = (await response.json().catch(() => null)) as PreviewApiResponse | null;
      if (!data?.ok) {
        setError(data && "error" in data ? data.error : "Could not read that statement. Try again.");
        return;
      }
      setPreview(data.data.preview);
      setPassword("");
      setFile(null);
      setFileName(null);
      if (inputRef.current) inputRef.current.value = "";
      setStep("preview");
    } catch {
      setError("Could not read that statement. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleConfirm(rows: ImportCommitRow[]) {
    if (pending || !preview) return;
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/finance/import/bank/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: preview.accountId, rows }),
      });
      const data = (await response.json().catch(() => null)) as CommitApiResponse | null;
      if (!data?.ok) {
        setError(data && "error" in data ? data.error : "Could not save the statement. Try again.");
        return;
      }
      setResult(data.data);
      setStep("done");
      const parts = [
        `${data.data.importedTransactions} transaction${data.data.importedTransactions === 1 ? "" : "s"}`,
        `${data.data.importedTransfers} transfer${data.data.importedTransfers === 1 ? "" : "s"}`,
      ];
      toast.success(
        data.data.importedTransactions + data.data.importedTransfers > 0
          ? `Imported ${parts.join(" and ")}.`
          : "Nothing new to import.",
      );
      router.refresh();
    } catch {
      setError("Could not save the statement. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  const stepNumber = step === "upload" ? 1 : step === "preview" ? 2 : 3;
  const stepLabel = step === "upload" ? "Upload" : step === "preview" ? "Preview" : "Done";

  return (
    <div>
      <div className="mb-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-text-muted">
          Step {stepNumber} of 3 · {stepLabel}
        </p>
        <h2 className="mt-1 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
          Bank statement (PDF)
        </h2>
        <p className="mt-0.5 max-w-[620px] text-[13px] leading-relaxed text-text-muted">
          Import spending, income and UPI payments from a bank statement PDF. The PDF is read in
          memory and never stored.
        </p>
      </div>

      {step === "upload" ? (
        accounts.length === 0 ? (
          <EmptyState
            title="Add an account first."
            description="Statement rows import into one of your Finance accounts."
            action={
              <Button asChild variant="outline" size="sm" className="h-11 md:h-9">
                <Link href="/finance/accounts">Go to Accounts</Link>
              </Button>
            }
          />
        ) : (
          <form onSubmit={handleRead} className="space-y-6">
            <div className="max-w-[360px] space-y-1.5">
              <Label htmlFor="bank-import-account">Account</Label>
              <NativeSelect
                id="bank-import-account"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
                disabled={pending}
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                    {account.last4 ? ` · ending ${account.last4}` : ""}
                  </option>
                ))}
              </NativeSelect>
              <p className="text-[12px] text-text-muted">
                Rows import into this account. Choose it before reading the file.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle md:h-9">
                  <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Choose PDF file
                  <input
                    ref={inputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
                  />
                </label>
                {fileName ? (
                  <span className="flex min-w-0 items-center gap-2 text-[13px] text-text-muted">
                    <FileText className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{fileName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        handleFile(null);
                        if (inputRef.current) inputRef.current.value = "";
                      }}
                      aria-label="Remove file"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text md:h-8 md:w-8"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </span>
                ) : (
                  <span className="text-[12px] text-text-muted">PDF, up to 10 MB.</span>
                )}
              </div>

              <div className="max-w-[360px] space-y-1.5">
                <Label htmlFor="bank-pdf-password">PDF password</Label>
                <Input
                  id="bank-pdf-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="off"
                  placeholder="If the PDF is locked"
                />
                <p className="text-[12px] text-text-muted">
                  Used once in memory and never saved. Leave blank if the PDF has no password.
                </p>
              </div>
            </div>

            {error ? (
              <p role="alert" className="text-[12px] text-danger">
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={pending}>
              <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {pending ? "Reading…" : "Read statement"}
            </Button>
          </form>
        )
      ) : null}

      {step === "preview" && preview ? (
        <div className="space-y-5">
          <div>
            <h3 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
              Review statement
            </h3>
            <p className="mt-0.5 text-[12px] text-text-muted">
              {[
                preview.bankName ?? "Bank statement",
                preview.from || preview.to
                  ? `${formatDate(preview.from)} to ${formatDate(preview.to)}`
                  : null,
                `into ${preview.accountName}`,
              ]
                .filter(Boolean)
                .join(" · ")}
              . Nothing is saved until you confirm.
            </p>
          </div>
          <StatementPreview
            preview={preview}
            categories={categories}
            accounts={accounts}
            accountId={preview.accountId}
            pending={pending}
            error={error}
            confirmLabel={(count) => `Import ${count} row${count === 1 ? "" : "s"}`}
            onConfirm={handleConfirm}
            onReset={reset}
          />
        </div>
      ) : null}

      {step === "done" && result ? (
        <div className="space-y-5">
          <div role="status" className="flex items-start gap-3 border-l-2 border-success pl-3">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-success"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-text">Statement imported.</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                Imported {result.importedTransactions} transaction
                {result.importedTransactions === 1 ? "" : "s"} and {result.importedTransfers}{" "}
                transfer{result.importedTransfers === 1 ? "" : "s"}.
                {result.duplicatesSkipped > 0
                  ? ` ${result.duplicatesSkipped} duplicate${result.duplicatesSkipped === 1 ? "" : "s"} skipped.`
                  : ""}
                {result.accountBalancePaise != null
                  ? ` Balance is now ${formatINR(result.accountBalancePaise)}.`
                  : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/finance/transactions?month=all">View transactions</Link>
            </Button>
            <Button type="button" variant="outline" onClick={reset}>
              Import another statement
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
