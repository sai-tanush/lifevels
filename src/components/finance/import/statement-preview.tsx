"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { useToast } from "@/components/lifeos/toast";
import { createCategorizeRuleAction } from "@/app/(lifeos)/finance/categories/rules-actions";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CategoryOption, FinType } from "../types";
import type {
  ImportCommitRow,
  ImportPreview,
  ImportPreviewRow,
} from "@/server/services/ingest/types";

export type ImportAccountOption = {
  id: string;
  name: string;
  type: string;
  last4?: string | null;
};

type EditableRow = ImportPreviewRow & {
  checked: boolean;
  categoryId: string | null;
  type: FinType;
  mode: "transaction" | "transfer";
  otherAccountId: string | null;
};

function initialRows(preview: ImportPreview): EditableRow[] {
  return preview.rows.map((row) => ({
    ...row,
    checked: row.status === "new",
    categoryId: row.categoryId,
    type: row.type,
    mode: row.transfer?.candidate ? "transfer" : "transaction",
    otherAccountId: row.transfer?.otherAccountId ?? null,
  }));
}

function categoryOptionsFor(
  categories: CategoryOption[],
  type: FinType,
  currentId: string | null,
): CategoryOption[] {
  return categories.filter((category) => category.type === type || category.id === currentId);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function StatementPreview({
  preview,
  categories,
  accounts,
  accountId,
  pending,
  error,
  confirmLabel,
  onConfirm,
  onReset,
}: {
  preview: ImportPreview;
  categories: CategoryOption[];
  accounts: ImportAccountOption[];
  accountId: string | null;
  pending: boolean;
  error: string | null;
  confirmLabel: (count: number) => string;
  onConfirm: (rows: ImportCommitRow[]) => void | Promise<void>;
  onReset?: () => void;
}) {
  const toast = useToast();
  const [rows, setRows] = React.useState<EditableRow[]>(() => initialRows(preview));
  const [ruleOpen, setRuleOpen] = React.useState(false);
  const [rulePattern, setRulePattern] = React.useState("");
  const [ruleMatch, setRuleMatch] = React.useState<"contains" | "starts_with">("contains");
  const [ruleCategoryId, setRuleCategoryId] = React.useState("");
  const [ruleError, setRuleError] = React.useState<string | null>(null);
  const [rulePending, setRulePending] = React.useState(false);

  React.useEffect(() => {
    setRows(initialRows(preview));
  }, [preview]);

  const otherAccounts = accounts.filter((account) => account.id !== accountId);
  const importable = rows.filter((row) => row.status !== "duplicate");
  const selected = importable.filter((row) => row.checked);
  const allChecked = importable.length > 0 && importable.every((row) => row.checked);
  const needsAccount = selected.some((row) => row.mode === "transfer" && !row.otherAccountId);

  function patchRow(index: number, patch: Partial<EditableRow>) {
    setRows((previous) =>
      previous.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
  }

  function changeType(row: EditableRow, index: number, nextType: FinType) {
    const currentCategory = row.categoryId
      ? categories.find((category) => category.id === row.categoryId)
      : null;
    patchRow(index, {
      type: nextType,
      categoryId: currentCategory && currentCategory.type === nextType ? row.categoryId : null,
    });
  }

  function changeMode(row: EditableRow, index: number, value: string) {
    if (value === "transfer") {
      patchRow(index, { mode: "transfer" });
      return;
    }
    if (value === "income" || value === "expense") {
      changeType(row, index, value);
      patchRow(index, {
        mode: "transaction",
        type: value,
        categoryId:
          row.categoryId &&
          categories.find((category) => category.id === row.categoryId)?.type === value
            ? row.categoryId
            : null,
      });
    }
  }

  function setCategoryForSelected(categoryId: string) {
    if (!categoryId) return;
    setRows((previous) =>
      previous.map((row) =>
        row.checked && row.status !== "duplicate" && row.mode === "transaction"
          ? { ...row, categoryId }
          : row,
      ),
    );
  }

  function skipDuplicates() {
    setRows((previous) =>
      previous.map((row) =>
        row.status === "duplicate" || row.status === "possible_duplicate"
          ? { ...row, checked: false }
          : row,
      ),
    );
  }

  function openRuleSheet() {
    const first = selected[0];
    if (!first) return;
    setRulePattern((first.merchant || first.narration).trim().slice(0, 80));
    setRuleMatch("contains");
    setRuleCategoryId(first.categoryId ?? categories[0]?.id ?? "");
    setRuleError(null);
    setRuleOpen(true);
  }

  async function saveRule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ruleCategoryId) {
      setRuleError("Choose a category.");
      return;
    }
    setRulePending(true);
    setRuleError(null);
    const result = await createCategorizeRuleAction({
      pattern: rulePattern,
      match: ruleMatch,
      categoryId: ruleCategoryId,
    });
    setRulePending(false);
    if (!result.ok) {
      setRuleError(result.error);
      return;
    }
    setRows((previous) =>
      previous.map((row) =>
        row.checked && row.status !== "duplicate" && row.mode === "transaction"
          ? { ...row, categoryId: ruleCategoryId }
          : row,
      ),
    );
    setRuleOpen(false);
    toast.success("Rule saved. Matching rows now use that category.");
  }

  function confirm() {
    if (pending || !selected.length || needsAccount) return;
    const payload: ImportCommitRow[] = selected.map((row) => ({
      date: row.date,
      narration: row.narration,
      amountPaise: row.amountPaise,
      type: row.type,
      categoryId: row.mode === "transfer" ? null : row.categoryId,
      importKey: row.importKey,
      mode: row.mode,
      otherAccountId: row.mode === "transfer" ? row.otherAccountId : null,
    }));
    void onConfirm(payload);
  }

  const closing = preview.balance.statementClosingPaise;
  const planvell = preview.balance.planvellBalancePaise;
  const possible = preview.summary.possibleDuplicateCount;

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <p data-import-summary className="text-[13px] tabular-nums text-text">
          {preview.summary.newCount} new, {preview.summary.duplicateCount} duplicate
          {preview.summary.duplicateCount === 1 ? "" : "s"}, {preview.summary.transferCount} transfer
          {preview.summary.transferCount === 1 ? "" : "s"}, {preview.summary.unreadableCount} unreadable
          line{preview.summary.unreadableCount === 1 ? "" : "s"}
          {possible > 0 ? `, ${possible} possible duplicate${possible === 1 ? "" : "s"}` : ""}
        </p>
        {closing != null ? (
          <p data-balance-check className="text-[12px] tabular-nums text-text-muted">
            Statement closing balance {formatINR(closing)} vs Planvell{" "}
            {planvell != null ? formatINR(planvell) : "—"}
            {preview.balance.matches === true
              ? " · They match."
              : preview.balance.matches === false && planvell != null
                ? ` · They differ by ${formatINR(Math.abs(closing - planvell))}.`
                : ""}
          </p>
        ) : null}
        {preview.unreadable > 0 ? (
          <p className="text-[12px] text-text-muted">
            {plural(preview.unreadable, "line")} couldn&apos;t be read and will be skipped. Check the
            rows below before importing.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-11 items-center gap-2 text-[12px] text-text-muted lg:h-9">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[var(--accent)]"
            checked={allChecked}
            onChange={() =>
              setRows((previous) =>
                previous.map((row) =>
                  row.status === "duplicate" ? row : { ...row, checked: !allChecked },
                ),
              )
            }
            aria-label="Select all rows"
          />
          Select all
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 lg:h-9"
          onClick={skipDuplicates}
        >
          Skip duplicates
        </Button>
        <NativeSelect
          aria-label="Set category for selected"
          value=""
          onChange={(event) => setCategoryForSelected(event.target.value)}
          disabled={selected.length === 0 || pending}
          className="h-11 w-full max-w-full text-[13px] sm:w-auto sm:max-w-[200px] lg:h-9"
        >
          <option value="">Set category…</option>
          <optgroup label="Expense">
            {categories
              .filter((category) => category.type === "expense")
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </optgroup>
          <optgroup label="Income">
            {categories
              .filter((category) => category.type === "income")
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </optgroup>
        </NativeSelect>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 lg:h-9"
          onClick={openRuleSheet}
          disabled={selected.length === 0 || pending}
        >
          Always categorise like this
        </Button>
      </div>

      <div className="hidden grid-cols-[28px_78px_minmax(0,1fr)_170px_180px_120px] gap-x-3 border-b border-border pb-1.5 text-[11px] font-medium uppercase tracking-[0.04em] text-text-muted md:grid">
        <span />
        <span>Date</span>
        <span>Narration</span>
        <span>Category</span>
        <span>Type</span>
        <span className="text-right">Amount</span>
      </div>

      <ul className="divide-y divide-border border-y border-border">
        {rows.map((row, index) => {
          const duplicate = row.status === "duplicate";
          const rowCategories = categoryOptionsFor(categories, row.type, row.categoryId);
          const chips = (
            <>
              {duplicate ? <Badge>Duplicate</Badge> : null}
              {row.status === "possible_duplicate" ? (
                <Badge className="text-warning">Possible duplicate</Badge>
              ) : null}
              {row.status === "new" && row.mode !== "transfer" ? <Badge>New</Badge> : null}
              {row.mode === "transfer" ? <Badge>Transfer</Badge> : null}
              {row.reconciled === false ? (
                <Badge className="text-warning">Check balance</Badge>
              ) : null}
            </>
          );
          return (
            <li
              key={`${row.importKey}-${index}`}
              data-import-row
              className={cn(
                "grid grid-cols-[44px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 py-3 md:grid-cols-[28px_78px_minmax(0,1fr)_170px_180px_120px]",
                duplicate && "text-text-muted",
              )}
            >
              <label className="flex h-11 w-11 items-center justify-center md:row-start-1 lg:h-8 md:w-6">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={row.checked}
                  disabled={duplicate || pending}
                  onChange={(event) => patchRow(index, { checked: event.target.checked })}
                  aria-label={`Select row ${index + 1}: ${row.narration || row.date}`}
                />
              </label>

              <span className="hidden pt-0.5 text-[12px] tabular-nums text-text-muted md:col-start-2 md:row-start-1 md:block">
                {row.date}
              </span>

              <div className="min-w-0 md:col-start-3 md:row-start-1">
                <div className="mb-1 flex items-baseline justify-between gap-2 md:hidden">
                  <span className="text-[12px] tabular-nums text-text-muted">{row.date}</span>
                  <span
                    className={cn(
                      "text-[13px] font-medium tabular-nums",
                      row.type === "income" ? "text-success" : "text-text",
                      duplicate && "text-text-muted",
                    )}
                  >
                    {row.type === "income" ? "+" : "−"}
                    {formatINR(row.amountPaise)}
                  </span>
                </div>
                <p className="break-words text-[13px] text-text">
                  {row.narration || <span className="text-text-muted">No narration</span>}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{chips}</div>
              </div>

              <div className="col-start-2 min-w-0 md:col-start-4 md:row-start-1">
                {row.mode === "transfer" ? (
                  <span className="text-[12px] text-text-muted">Transfer</span>
                ) : (
                  <NativeSelect
                    aria-label={`Category for row ${index + 1}`}
                    value={row.categoryId ?? ""}
                    onChange={(event) =>
                      patchRow(index, { categoryId: event.target.value || null })
                    }
                    disabled={duplicate || pending}
                    className="h-11 w-full min-w-0 max-w-full text-[13px] lg:h-9"
                  >
                    <option value="">Uncategorised</option>
                    {rowCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </div>

              <div className="col-start-2 flex min-w-0 flex-col gap-1.5 md:col-start-5 md:row-start-1">
                {row.transfer?.candidate ? (
                  <NativeSelect
                    aria-label={`Type for row ${index + 1}`}
                    value={row.mode === "transfer" ? "transfer" : row.type}
                    onChange={(event) => changeMode(row, index, event.target.value)}
                    disabled={duplicate || pending}
                    className="h-11 w-full min-w-0 max-w-full text-[13px] lg:h-9"
                  >
                    <option value="transfer">Transfer</option>
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </NativeSelect>
                ) : (
                  <NativeSelect
                    aria-label={`Type for row ${index + 1}`}
                    value={row.type}
                    onChange={(event) =>
                      changeType(row, index, event.target.value as FinType)
                    }
                    disabled={duplicate || pending}
                    className="h-11 w-full min-w-0 max-w-full text-[13px] lg:h-9"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </NativeSelect>
                )}
                {row.mode === "transfer" ? (
                  <NativeSelect
                    aria-label={`Transfer account for row ${index + 1}`}
                    value={row.otherAccountId ?? ""}
                    onChange={(event) =>
                      patchRow(index, { otherAccountId: event.target.value || null })
                    }
                    disabled={duplicate || pending}
                    className="h-11 w-full min-w-0 max-w-full text-[13px] lg:h-9"
                  >
                    <option value="">Choose account</option>
                    {otherAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                        {account.last4 ? ` · ${account.last4}` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                ) : null}
              </div>

              <span
                className={cn(
                  "hidden text-right text-[13px] font-medium tabular-nums md:col-start-6 md:row-start-1 md:block",
                  row.type === "income" ? "text-success" : "text-text",
                  duplicate && "text-text-muted",
                )}
              >
                {row.type === "income" ? "+" : "−"}
                {formatINR(row.amountPaise)}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] z-10 -mx-4 border-t border-border bg-bg px-4 py-3 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            onClick={confirm}
            disabled={pending || selected.length === 0 || needsAccount}
          >
            {pending ? "Importing…" : confirmLabel(selected.length)}
          </Button>
          {onReset ? (
            <Button type="button" variant="outline" onClick={onReset} disabled={pending}>
              Choose another file
            </Button>
          ) : null}
          {needsAccount ? (
            <span className="text-[12px] text-warning">Choose the other account for transfers.</span>
          ) : null}
          {error ? (
            <span role="alert" className="text-[12px] text-danger">
              {error}
            </span>
          ) : null}
        </div>
      </div>

      <ResponsiveSheet
        open={ruleOpen}
        onOpenChange={setRuleOpen}
        title="Always categorise like this"
        description="Future imports with this wording in the narration will use this category."
      >
        <form onSubmit={saveRule} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rule-pattern">Word or phrase</Label>
            <Input
              id="rule-pattern"
              value={rulePattern}
              onChange={(event) => setRulePattern(event.target.value)}
              maxLength={80}
              required
              disabled={rulePending}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rule-match">Match</Label>
              <NativeSelect
                id="rule-match"
                value={ruleMatch}
                onChange={(event) =>
                  setRuleMatch(event.target.value as "contains" | "starts_with")
                }
                disabled={rulePending}
              >
                <option value="contains">Contains</option>
                <option value="starts_with">Starts with</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-category">Category</Label>
              <NativeSelect
                id="rule-category"
                value={ruleCategoryId}
                onChange={(event) => setRuleCategoryId(event.target.value)}
                disabled={rulePending}
              >
                <option value="">Choose category</option>
                <optgroup label="Expense">
                  {categories
                    .filter((category) => category.type === "expense")
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Income">
                  {categories
                    .filter((category) => category.type === "income")
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </optgroup>
              </NativeSelect>
            </div>
          </div>
          {ruleError ? (
            <p role="alert" className="text-[12px] text-danger">
              {ruleError}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 lg:h-9"
              onClick={() => setRuleOpen(false)}
              disabled={rulePending}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" className="h-11 lg:h-9" disabled={rulePending}>
              {rulePending ? "Saving…" : "Save rule"}
            </Button>
          </div>
        </form>
      </ResponsiveSheet>
    </div>
  );
}
