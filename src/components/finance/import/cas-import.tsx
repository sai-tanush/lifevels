"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ShowMore } from "@/components/lifeos/show-more";
import { useToast } from "@/components/lifeos/toast";
import { setNavRefreshEnabledAction } from "@/app/(lifeos)/finance/import/actions";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import type {
  CasImportResult,
  CasPreview,
  CasPreviewScheme,
  CasPreviewTransaction,
} from "@/server/services/cas/plan";
import type { CasStatement } from "@/server/services/cas/types";

type Step = "upload" | "preview" | "done";

type PreviewApiResponse =
  | { ok: true; data: { preview: CasPreview; statement: CasStatement } }
  | { ok: false; error: string };

type CommitApiResponse =
  | { ok: true; data: CasImportResult }
  | { ok: false; error: string };

const UNITS_FORMAT = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 4 });
const DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const TYPE_LABEL: Record<CasPreviewTransaction["type"], string> = {
  purchase: "Purchase",
  sip: "SIP",
  switch_in: "Switch in",
  redemption: "Redemption",
  switch_out: "Switch out",
  other: "Other",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return DATE_FORMAT.format(new Date(Date.UTC(year, month - 1, day)));
}

function formatUnits(value: number): string {
  return UNITS_FORMAT.format(value);
}

function formatNav(value: number | null): string {
  if (value == null) return "—";
  return formatINR(Math.round(value * 100), { decimals: true });
}

function importSummary(result: CasImportResult): string {
  const parts: string[] = [];
  if (result.newHoldings > 0) {
    parts.push(`${result.newHoldings} new ${result.newHoldings === 1 ? "scheme" : "schemes"}`);
  }
  if (result.matchedHoldings > 0) {
    parts.push(
      `${result.matchedHoldings} matched ${result.matchedHoldings === 1 ? "holding" : "holdings"}`,
    );
  }
  if (result.addedTransactions > 0) {
    parts.push(
      `${result.addedTransactions} ${result.addedTransactions === 1 ? "transaction" : "transactions"}`,
    );
  }
  const head =
    parts.length > 0 ? `Imported ${parts.join(", ")}` : "No new holdings or transactions";
  const extras: string[] = [];
  if (result.duplicatesSkipped > 0) {
    extras.push(
      `${result.duplicatesSkipped} duplicate${result.duplicatesSkipped === 1 ? "" : "s"} skipped`,
    );
  }
  if (result.valuationsUpdated > 0) {
    extras.push(
      `value${result.valuationsUpdated === 1 ? "" : "s"} set for ${result.valuationsUpdated} ${result.valuationsUpdated === 1 ? "scheme" : "schemes"}`,
    );
  }
  return `${head}${extras.length > 0 ? ` · ${extras.join(" · ")}` : ""}.`;
}

function SummaryStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <div>
      <dt className="text-[12px] text-text-muted">{label}</dt>
      <dd className="mt-0.5 text-[20px] font-semibold leading-tight tabular-nums text-text">
        {value}
        <span className="mt-0.5 block text-[12px] font-normal leading-normal text-text-muted">
          {hint}
        </span>
      </dd>
    </div>
  );
}

function SchemePreview({ scheme }: { scheme: CasPreviewScheme }) {
  const [shown, setShown] = React.useState(10);
  const visible = scheme.transactions.slice(0, shown);
  const duplicates = scheme.transactions.filter((transaction) => transaction.duplicate).length;
  const toAdd = scheme.transactions.length - duplicates;

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-text">
            <span className="min-w-0 break-words">{scheme.name}</span>
            {scheme.match.status === "new" ? (
              <Badge>New</Badge>
            ) : (
              <Badge className="text-success">Matched</Badge>
            )}
          </p>
          <p className="mt-0.5 text-[12px] text-text-muted">
            {[
              scheme.folio ? `Folio ${scheme.folio}` : null,
              scheme.amc,
              scheme.isin ? `ISIN ${scheme.isin}` : null,
              scheme.amfiCode ? `AMFI ${scheme.amfiCode}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {scheme.match.status === "matched" &&
          scheme.match.holdingName.toLowerCase() !== scheme.name.toLowerCase() ? (
            <p className="mt-0.5 text-[12px] text-text-muted">
              Links to your holding “{scheme.match.holdingName}”.
            </p>
          ) : null}
        </div>
        <div className="shrink-0 text-right text-[12px] tabular-nums">
          <p className="text-text">{formatINR(scheme.valuePaise ?? 0)}</p>
          <p className="text-text-muted">
            {formatUnits(scheme.units)} units · NAV {formatNav(scheme.nav)}
          </p>
          <p className="text-text-muted">as on {formatDate(scheme.valuationDate)}</p>
        </div>
      </div>

      <p className="mt-2 text-[12px] tabular-nums text-text-muted">
        {toAdd} transaction{toAdd === 1 ? "" : "s"} to add
        {duplicates > 0 ? ` · ${duplicates} duplicate${duplicates === 1 ? "" : "s"} skipped` : ""}
      </p>

      {scheme.transactions.length === 0 ? (
        <EmptyState title="No purchases, SIPs, redemptions or switches for this scheme." />
      ) : (
        <div className="mt-2 border-t border-border pt-1">
          <ul className="divide-y divide-border/70">
            {visible.map((transaction, index) => (
              <li
                key={`${transaction.dedupKey}-${index}`}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-[13px]"
              >
                <span className="w-[92px] shrink-0 text-[12px] tabular-nums text-text-muted">
                  {formatDate(transaction.date)}
                </span>
                <span className="min-w-0 flex-1 truncate text-text">
                  {TYPE_LABEL[transaction.type]}
                  {transaction.description && transaction.description !== TYPE_LABEL[transaction.type] ? (
                    <span className="text-text-muted"> · {transaction.description}</span>
                  ) : null}
                </span>
                {transaction.duplicate ? (
                  <Badge className="shrink-0">Already imported</Badge>
                ) : null}
                <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                  {formatUnits(transaction.units)} units
                </span>
                <span
                  className={cn(
                    "w-[104px] shrink-0 text-right text-[13px] font-medium tabular-nums",
                    transaction.direction === "in" ? "text-success" : "text-text",
                    transaction.duplicate && "text-text-muted",
                  )}
                >
                  {transaction.direction === "in" ? "+" : "−"}
                  {formatINR(transaction.amountPaise)}
                </span>
              </li>
            ))}
          </ul>
          <ShowMore
            shown={shown}
            total={scheme.transactions.length}
            step={20}
            onShowMore={() => setShown((count) => count + 20)}
          />
        </div>
      )}
    </li>
  );
}

function NavRefreshToggle({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = React.useState(initialEnabled);
  const [pending, setPending] = React.useState(false);
  const toast = useToast();

  async function toggle() {
    const next = !enabled;
    setPending(true);
    const result = await setNavRefreshEnabledAction(next);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setEnabled(next);
    toast.success(result.message ?? "Saved.");
  }

  return (
    <div className="mt-10 border-t border-border pt-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[14px] font-medium text-text">
            Update fund values daily from AMFI
          </h3>
          <p className="mt-0.5 max-w-[580px] text-[12px] leading-relaxed text-text-muted">
            Off by default. Once a day, AMFI&apos;s public NAV file values funds that have an AMFI
            code using the units saved from your statements.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[12px] text-text-muted">{enabled ? "On" : "Off"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Update fund values daily from AMFI"
            disabled={pending}
            onClick={() => void toggle()}
            className="flex h-11 w-11 items-center justify-center rounded-md disabled:opacity-60"
          >
            <span
              className={cn(
                "relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-150 ease-out",
                enabled ? "bg-accent" : "bg-bg-muted",
              )}
            >
              <span
                className={cn(
                  "inline-block h-4 w-4 rounded-full bg-bg shadow-sm transition-transform duration-150 ease-out",
                  enabled ? "translate-x-[18px]" : "translate-x-[2px]",
                )}
              />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function CasImport({ navRefreshEnabled }: { navRefreshEnabled: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [step, setStep] = React.useState<Step>("upload");
  const [file, setFile] = React.useState<File | null>(null);
  const [password, setPassword] = React.useState("");
  const [preview, setPreview] = React.useState<CasPreview | null>(null);
  const [statement, setStatement] = React.useState<CasStatement | null>(null);
  const [result, setResult] = React.useState<CasImportResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [reportHint, setReportHint] = React.useState(false);

  function reset() {
    setStep("upload");
    setFile(null);
    setPassword("");
    setPreview(null);
    setStatement(null);
    setResult(null);
    setError(null);
    setReportHint(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleFile(next: File | null) {
    setError(null);
    setFile(next);
  }

  async function handleRead(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!file) {
      setError("Choose your CAS PDF first.");
      return;
    }
    setPending(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("password", password);
      const response = await fetch("/finance/import/cas/preview", {
        method: "POST",
        body: form,
      });
      const data = (await response.json().catch(() => null)) as PreviewApiResponse | null;
      if (!data?.ok) {
        setError(data && "error" in data ? data.error : "Could not read that statement. Try again.");
        return;
      }
      setPreview(data.data.preview);
      setStatement(data.data.statement);
      setStep("preview");
    } catch {
      setError("Could not read that statement. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleConfirm() {
    if (!statement || pending) return;
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/finance/import/cas/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statement }),
      });
      const data = (await response.json().catch(() => null)) as CommitApiResponse | null;
      if (!data?.ok) {
        setError(data && "error" in data ? data.error : "Could not save the statement. Try again.");
        return;
      }
      setResult(data.data);
      setStep("done");
      toast.success(importSummary(data.data));
      router.refresh();
    } catch {
      setError("Could not save the statement. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  const transactionCount = preview?.totals.transactionsToAdd ?? 0;
  const canConfirm =
    preview != null &&
    preview.schemes.length > 0 &&
    !pending &&
    (transactionCount > 0 ||
      preview.totals.newSchemes > 0 ||
      preview.totals.matchedSchemes > 0);

  return (
    <div>
      <div className="mb-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-text-muted">
          Step {step === "upload" ? 1 : step === "preview" ? 2 : 3} of 3 ·{" "}
          {step === "upload" ? "Upload" : step === "preview" ? "Preview" : "Done"}
        </p>
        <h2 className="mt-1 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
          Mutual fund statement (CAS)
        </h2>
        <p className="mt-0.5 max-w-[620px] text-[13px] leading-relaxed text-text-muted">
          Import folios, units, transactions and values from a CAMS or KFintech Consolidated
          Account Statement.
        </p>
      </div>

      {step === "upload" ? (
        <form onSubmit={handleRead} className="space-y-6">
          <div className="max-w-[620px] space-y-2">
            <p className="text-[13px] leading-relaxed text-text-muted">
              Request a CAS from CAMS or KFintech (or MF Central). Choose a password when you
              request it — the PDF arrives by email. Enter that same password below. The password
              is used once in memory and never saved, and the PDF is not stored.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle lg:h-9">
                <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Choose PDF
                <input
                  ref={inputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="sr-only"
                  onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
                />
              </label>
              {file ? (
                <span className="flex min-w-0 items-center gap-2 text-[13px] text-text-muted">
                  <FileText className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      handleFile(null);
                      if (inputRef.current) inputRef.current.value = "";
                    }}
                    aria-label="Remove file"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </span>
              ) : (
                <span className="text-[12px] text-text-muted">PDF, up to 10 MB.</span>
              )}
            </div>

            <div className="max-w-[360px] space-y-1.5">
              <Label htmlFor="cas-password">PDF password</Label>
              <Input
                id="cas-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="off"
                placeholder="Chosen when you requested the CAS"
              />
              <p className="text-[12px] text-text-muted">
                Leave blank if the PDF has no password.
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
      ) : null}

      {step === "preview" && preview ? (
        <div className="space-y-8">
          <div>
            <h3 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
              Review statement
            </h3>
            <p className="mt-0.5 text-[12px] text-text-muted">
              {preview.statementDate
                ? `Values as on ${formatDate(preview.statementDate)}.`
                : "Statement date not found; values use each scheme's NAV date."}{" "}
              Nothing is saved until you confirm.
            </p>
          </div>

          {preview.totals.unreadableLines > 0 ? (
            <div className="space-y-1 border-l-2 border-warning pl-3">
              <p className="text-[13px] text-text">
                {preview.totals.unreadableLines} line
                {preview.totals.unreadableLines === 1 ? "" : "s"} couldn&apos;t be read.
              </p>
              <p className="text-[12px] leading-relaxed text-text-muted">
                Check the schemes and transactions below before importing.
                <button
                  type="button"
                  onClick={() => setReportHint((value) => !value)}
                  aria-expanded={reportHint}
                  className="ml-2 inline-flex min-h-11 items-center text-[12px] font-medium text-accent-text underline-offset-4 hover:underline lg:min-h-8"
                >
                  Report a problem
                </button>
              </p>
              {reportHint ? (
                <p className="text-[12px] leading-relaxed text-text-muted">
                  Mention whether the statement is from CAMS or KFintech and whether it is a
                  detailed statement. Never share your password or full folio numbers.
                </p>
              ) : null}
            </div>
          ) : null}

          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 @min-[640px]:grid-cols-4">
            <SummaryStat
              label="New schemes"
              value={preview.totals.newSchemes}
              hint="Created in Investments"
            />
            <SummaryStat
              label="Matched schemes"
              value={preview.totals.matchedSchemes}
              hint="Linked to existing holdings"
            />
            <SummaryStat
              label="Transactions to add"
              value={preview.totals.transactionsToAdd}
              hint="As transfers, from the statement"
            />
            <SummaryStat
              label="Duplicates skipped"
              value={preview.totals.duplicatesSkipped}
              hint="Already imported"
            />
          </dl>

          {preview.schemes.length === 0 ? (
            <EmptyState title="No schemes found in this statement." />
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {preview.schemes.map((scheme) => (
                <SchemePreview key={scheme.key} scheme={scheme} />
              ))}
            </ul>
          )}

          {error ? (
            <p role="alert" className="text-[12px] text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void handleConfirm()} disabled={!canConfirm}>
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {pending
                ? "Importing…"
                : transactionCount > 0
                  ? `Import ${transactionCount} transaction${transactionCount === 1 ? "" : "s"}`
                  : "Save values"}
            </Button>
            <Button type="button" variant="outline" onClick={reset} disabled={pending}>
              Choose another file
            </Button>
          </div>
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
                {importSummary(result)}
              </p>
              {result.unreadableLines > 0 ? (
                <p className="mt-0.5 text-[12px] text-text-muted">
                  {result.unreadableLines} line{result.unreadableLines === 1 ? "" : "s"} couldn&apos;t
                  be read.
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/finance/investments">View investments</Link>
            </Button>
            <Button type="button" variant="outline" onClick={reset}>
              Import another statement
            </Button>
          </div>
        </div>
      ) : null}

      <NavRefreshToggle initialEnabled={navRefreshEnabled} />
    </div>
  );
}
