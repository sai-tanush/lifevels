"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Pencil, Plus, Target, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatTile } from "@/components/lifeos/stat-tile";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { areaColorVar } from "@/lib/area-colors";
import { resolveIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import {
  copyLastMonthBudgetsAction,
  deleteBudgetAction,
  setBudgetAction,
} from "@/app/(lifeos)/finance/actions";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import type { BudgetRow, CategoryOption } from "./types";
import { ResponsiveMoney } from "./money-value";
import { Toast, useToast } from "./toast";
import { paiseToInput, sanitizeAmountInput } from "./utils";

function BudgetItemRow({
  row,
  month,
  onSaved,
  onRemoved,
}: {
  row: BudgetRow;
  month: string;
  onSaved: (message: string) => void;
  onRemoved: (message: string) => void;
}) {
  const [limit, setLimit] = React.useState(paiseToInput(row.limitPaise));
  const [editing, setEditing] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const Icon = resolveIcon(row.icon);

  React.useEffect(() => {
    setLimit(paiseToInput(row.limitPaise));
  }, [row.limitPaise]);

  const dirty = parseRupeesToPaise(limit) !== row.limitPaise;

  function startEditing() {
    setLimit(paiseToInput(row.limitPaise));
    setError(null);
    setEditing(true);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }

  function cancelEditing() {
    setLimit(paiseToInput(row.limitPaise));
    setError(null);
    setEditing(false);
  }

  async function saveLimit() {
    if (pending) return;
    const limitPaise = parseRupeesToPaise(limit);
    if (limitPaise === null || limitPaise <= 0) {
      setError("Enter a monthly limit above ₹0.");
      inputRef.current?.focus();
      return;
    }
    if (limitPaise === row.limitPaise) {
      setEditing(false);
      setError(null);
      return;
    }
    setPending(true);
    setError(null);
    const result = await setBudgetAction({ categoryId: row.categoryId, month, limitPaise });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setEditing(false);
    onSaved(`${row.name} budget saved`);
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveLimit();
  }

  function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
    if (formRef.current?.contains(event.relatedTarget as Node | null)) return;
    if (!dirty) {
      setEditing(false);
      setError(null);
      return;
    }
    void saveLimit();
  }

  async function handleDelete() {
    setPending(true);
    setError(null);
    const result = await deleteBudgetAction(row.budgetId);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      setConfirming(false);
      return;
    }
    onRemoved(`${row.name} budget removed`);
  }

  const over = Math.max(0, row.spentPaise - row.limitPaise);
  const left = Math.max(0, row.limitPaise - row.spentPaise);

  return (
    <li className="py-3.5">
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bg-muted"
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" strokeWidth={1.75} style={{ color: areaColorVar(row.color) }} />
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 flex-1 truncate text-[13.5px] text-text">{row.name}</p>
            <div className="flex shrink-0 items-center gap-0.5">
              {editing ? (
                <form
                  ref={formRef}
                  onSubmit={handleSave}
                  className="flex items-center gap-0.5 md:gap-1"
                >
                  <div className="relative">
                    <span
                      className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[13px] text-text-muted"
                      aria-hidden="true"
                    >
                      ₹
                    </span>
                    <Input
                      ref={inputRef}
                      aria-label={`${row.name} monthly limit in rupees`}
                      aria-invalid={error ? true : undefined}
                      value={limit}
                      onChange={(event) => {
                        setLimit(sanitizeAmountInput(event.target.value));
                        if (error) setError(null);
                      }}
                      onBlur={handleBlur}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          cancelEditing();
                        }
                      }}
                      inputMode="decimal"
                      disabled={pending}
                      className="h-11 w-[104px] pl-6 pr-2 text-right tabular-nums md:h-8"
                    />
                  </div>
                  <button
                    type="submit"
                    aria-label={`Save ${row.name} limit`}
                    disabled={pending}
                    className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text disabled:opacity-50 md:h-8 md:w-8"
                  >
                    {pending ? (
                      <span className="text-[11px]" aria-hidden="true">
                        …
                      </span>
                    ) : (
                      <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Cancel editing ${row.name} limit`}
                    onClick={cancelEditing}
                    disabled={pending}
                    className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text disabled:opacity-50 md:h-8 md:w-8"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={startEditing}
                  aria-label={`Edit ${row.name} monthly limit, currently ${formatINR(row.limitPaise)}`}
                  className="group inline-flex h-11 items-center gap-1 rounded-md px-2 text-[13px] font-medium tabular-nums text-text transition-colors duration-150 ease-out hover:bg-bg-muted md:h-8"
                >
                  {formatINR(row.limitPaise)}
                  <Pencil
                    className="h-3 w-3 text-text-muted opacity-60 transition-opacity duration-150 ease-out md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              )}
              {confirming ? (
                <span className="flex items-center gap-2 text-[12px] text-text-muted">
                  Remove?
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={pending}
                    className="font-medium text-danger hover:underline"
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="inline-flex h-11 w-11 items-center justify-center text-text-muted hover:text-text md:h-8 md:w-8"
                    aria-label="Cancel remove"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Remove ${row.name} budget`}
                  onClick={() => setConfirming(true)}
                  className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger md:h-8 md:w-8"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <p className="text-[12px] tabular-nums text-text-muted">
            {formatINR(row.spentPaise)} spent of {formatINR(row.limitPaise)} · {Math.round(row.pct)}
            %
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
            <ProgressBar
              value={Math.min(row.spentPaise, row.limitPaise)}
              max={row.limitPaise}
              hideLabel
              label={`${row.name} budget`}
              color={
                row.status === "over"
                  ? "var(--danger)"
                  : row.status === "warning"
                    ? "var(--warning)"
                    : "var(--accent)"
              }
            />
            <span
              className={cn(
                "whitespace-nowrap text-right text-[12px] tabular-nums",
                row.status === "over"
                  ? "font-medium text-danger"
                  : row.status === "warning"
                    ? "font-medium text-warning"
                    : "text-text-muted",
              )}
            >
              {row.status === "over"
                ? `Over by ${formatINR(over)}`
                : left === 0
                  ? "Limit reached"
                  : `${formatINR(left)} left`}
            </span>
          </div>
          {error ? (
            <p role="alert" className="text-[12px] text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function BudgetsManager({
  month,
  rows,
  categories,
  totals,
}: {
  month: string;
  rows: BudgetRow[];
  categories: CategoryOption[];
  totals: { limitPaise: number; spentPaise: number; remainingPaise: number };
}) {
  const router = useRouter();
  const { toast, show, dismiss } = useToast();
  const [copying, setCopying] = React.useState(false);
  const [copyError, setCopyError] = React.useState<string | null>(null);
  const [addOpen, setAddOpen] = React.useState(false);

  const budgetedIds = new Set(rows.map((row) => row.categoryId));
  const available = categories.filter((category) => !budgetedIds.has(category.id));

  const [categoryId, setCategoryId] = React.useState(available[0]?.id ?? "");
  const [limit, setLimit] = React.useState("");
  const [addError, setAddError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);

  React.useEffect(() => {
    if (!available.some((category) => category.id === categoryId)) {
      setCategoryId(available[0]?.id ?? "");
    }
  }, [available, categoryId]);

  function handleSaved(message: string) {
    show({ message });
    router.refresh();
  }

  async function handleCopy() {
    setCopying(true);
    setCopyError(null);
    const result = await copyLastMonthBudgetsAction(month);
    setCopying(false);
    if (!result.ok) {
      setCopyError(result.error);
      return;
    }
    show({ message: result.message ?? "Copied." });
    router.refresh();
  }

  async function handleAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!categoryId) {
      setAddError("Choose a category.");
      return;
    }
    const limitPaise = parseRupeesToPaise(limit);
    if (limitPaise === null || limitPaise <= 0) {
      setAddError("Enter a valid limit.");
      return;
    }
    setAdding(true);
    setAddError(null);
    const result = await setBudgetAction({ categoryId, month, limitPaise });
    setAdding(false);
    if (!result.ok) {
      setAddError(result.error);
      return;
    }
    setLimit("");
    setAddOpen(false);
    show({ message: "Budget added" });
    router.refresh();
  }

  const pct =
    totals.limitPaise > 0 ? Math.round((totals.spentPaise / totals.limitPaise) * 1000) / 10 : 0;

  return (
    <div className="space-y-8">
      {rows.length > 0 ? (
        <div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-6 @min-[560px]:grid-cols-3">
            <StatTile label="Budgeted" value={<ResponsiveMoney paise={totals.limitPaise} />} />
            <StatTile label="Spent" value={<ResponsiveMoney paise={totals.spentPaise} />} />
            <StatTile
              label={totals.remainingPaise < 0 ? "Over budget" : "Remaining"}
              value={<ResponsiveMoney paise={Math.abs(totals.remainingPaise)} />}
              delta={totals.limitPaise > 0 ? `${pct}% of budget used` : undefined}
              deltaTone={totals.remainingPaise < 0 ? "negative" : pct >= 80 ? "muted" : "positive"}
            />
          </div>
          {totals.limitPaise > 0 ? (
            <div className="mt-5">
              <ProgressBar
                value={Math.min(totals.spentPaise, totals.limitPaise)}
                max={totals.limitPaise}
                hideLabel
                label="Overall monthly budget"
                color={
                  totals.spentPaise > totals.limitPaise
                    ? "var(--danger)"
                    : pct >= 80
                      ? "var(--warning)"
                      : "var(--accent)"
                }
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-text">Category limits</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={copying}
            >
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {copying ? "Copying…" : "Copy last month"}
            </Button>
            {available.length > 0 && rows.length > 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Add budget
              </Button>
            ) : null}
          </div>
        </div>
        {copyError ? (
          <p role="alert" className="mb-2 text-[12px] text-danger">
            {copyError}
          </p>
        ) : null}

        {rows.length === 0 ? (
          <EmptyState
            icon={Target}
            title="No budgets set for this month yet."
            action={
              available.length > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Add budget
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {rows.map((row) => (
              <BudgetItemRow
                key={row.budgetId}
                row={row}
                month={month}
                onSaved={handleSaved}
                onRemoved={(message) => {
                  show({ message });
                  router.refresh();
                }}
              />
            ))}
          </ul>
        )}

        {available.length === 0 && categories.length > 0 ? (
          <p className="mt-4 text-[13px] text-text-muted">
            Every expense category has a budget this month.
          </p>
        ) : null}
      </div>

      <ResponsiveSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add a budget"
        description="Set a monthly limit for an expense category."
      >
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="budget-category">Category</Label>
            <NativeSelect
              id="budget-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              disabled={adding}
            >
              {available.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="budget-limit">Monthly limit (₹)</Label>
            <div className="relative">
              <span
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-text-muted"
                aria-hidden="true"
              >
                ₹
              </span>
              <Input
                id="budget-limit"
                value={limit}
                onChange={(event) => setLimit(sanitizeAmountInput(event.target.value))}
                inputMode="decimal"
                placeholder="0"
                className="pl-7 tabular-nums"
                disabled={adding}
              />
            </div>
          </div>
          <Button type="submit" disabled={adding} className="w-full">
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {adding ? "Adding…" : "Add budget"}
          </Button>
          {addError ? (
            <p role="alert" className="text-[12px] text-danger">
              {addError}
            </p>
          ) : null}
        </form>
      </ResponsiveSheet>

      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}
