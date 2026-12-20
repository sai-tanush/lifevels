"use client";

import * as React from "react";
import { ArrowLeft, Delete, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { areaColorVar } from "@/lib/area-colors";
import { resolveIcon } from "@/lib/icons";
import { formatINR } from "@/lib/money";
import { createTransactionAction } from "@/app/(lifeos)/finance/actions";
import type { CategoryOption, FinType } from "./types";
import { ACCOUNTS, sanitizeAmountInput } from "./utils";

export function QuickAddTransaction({
  categories,
  today,
  focusTick = 0,
  autoFocus = false,
  idPrefix = "quick",
  onSaved,
}: {
  categories: CategoryOption[];
  today: string;
  /** Increment to move focus to the amount field (e.g. pressing `n`). */
  focusTick?: number;
  autoFocus?: boolean;
  /** Keeps element ids unique when the inline and sheet forms are both mounted. */
  idPrefix?: string;
  onSaved: (message: string) => void;
}) {
  const ids = {
    amount: `${idPrefix}-amount`,
    date: `${idPrefix}-date`,
    note: `${idPrefix}-note`,
    account: `${idPrefix}-account`,
    error: `${idPrefix}-amount-error`,
  };
  const [type, setType] = React.useState<FinType>("expense");
  const [amount, setAmount] = React.useState("");
  const [categoryId, setCategoryId] = React.useState<string | null>(null);
  const [date, setDate] = React.useState(today);
  const [note, setNote] = React.useState("");
  const [account, setAccount] = React.useState<string>("UPI");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const amountRef = React.useRef<HTMLInputElement>(null);

  const typeCategories = React.useMemo(
    () => categories.filter((category) => category.type === type),
    [categories, type],
  );

  const focusAmount = React.useCallback(() => {
    const el = amountRef.current;
    if (!el || el.offsetParent === null) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);

  React.useEffect(() => {
    if (autoFocus) {
      const timer = window.setTimeout(() => {
        if (amountRef.current?.offsetParent !== null) amountRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [autoFocus]);

  React.useEffect(() => {
    if (focusTick > 0) focusAmount();
  }, [focusTick, focusAmount]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "n" && event.key !== "N") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      focusAmount();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusAmount]);

  function switchType(next: FinType) {
    setType(next);
    setCategoryId(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number(amount);
    if (!amount || !Number.isFinite(parsed) || parsed <= 0) {
      setError("Enter an amount first.");
      amountRef.current?.focus();
      return;
    }
    const amountPaise = Math.round(parsed * 100);
    setError(null);
    setPending(true);
    const result = await createTransactionAction({
      date,
      amountPaise,
      type,
      categoryId,
      account: account || null,
      note: note.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setAmount("");
    setNote("");
    onSaved(`${type === "income" ? "Income" : "Expense"} of ${formatINR(amountPaise)} logged`);
    if (amountRef.current?.offsetParent !== null) amountRef.current?.focus();
  }

  function pressKey(key: string) {
    setError(null);
    if (key === "back") {
      setAmount((prev) => prev.slice(0, -1));
    } else if (key === "clear") {
      setAmount("");
    } else {
      setAmount((prev) => sanitizeAmountInput(prev + key));
    }
  }

  const amountPaisePreview = amount ? Math.round(Number(amount) * 100) : 0;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-[220px] space-y-1.5">
          <Label htmlFor={ids.amount}>Amount (₹)</Label>
          <div className="flex items-baseline gap-1.5 border-b border-border pb-1 transition-colors duration-150 ease-out focus-within:border-accent">
            <span className="text-[22px] font-medium text-text-muted" aria-hidden="true">
              ₹
            </span>
            <input
              ref={amountRef}
              id={ids.amount}
              name="amount"
              value={amount}
              onChange={(event) => {
                setAmount(sanitizeAmountInput(event.target.value));
                setError(null);
              }}
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              placeholder="0"
              aria-describedby={error ? ids.error : undefined}
              className="h-11 w-full min-w-0 bg-transparent text-[26px] font-semibold tracking-[-0.01em] tabular-nums text-text outline-none placeholder:text-text-muted/50"
            />
          </div>
          <p className="h-4 text-[12px] tabular-nums text-text-muted">
            {amountPaisePreview > 0 ? formatINR(amountPaisePreview, { decimals: true }) : ""}
          </p>
        </div>

        <div className="space-y-1.5">
          <span className="block text-[12px] font-medium text-text-muted">Type</span>
          <div
            role="group"
            aria-label="Transaction type"
            className="inline-flex rounded-md border border-border p-0.5"
          >
            {(["expense", "income"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={type === option}
                onClick={() => switchType(option)}
                className={
                  type === option
                    ? "inline-flex h-11 items-center rounded-[4px] bg-bg-muted px-3 text-[13px] font-medium text-text md:h-8"
                    : "inline-flex h-11 items-center rounded-[4px] px-3 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:text-text md:h-8"
                }
              >
                {option === "expense" ? "Expense" : "Income"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile numeric keypad */}
      <div className="grid grid-cols-3 gap-2 md:hidden" aria-label="Numeric keypad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => pressKey(key)}
            className="h-12 rounded-md border border-border bg-bg text-[17px] font-medium tabular-nums text-text transition-colors duration-150 ease-out active:bg-bg-muted"
          >
            {key}
          </button>
        ))}
        <button
          type="button"
          onClick={() => pressKey(".")}
          className="h-12 rounded-md border border-border bg-bg text-[17px] font-medium tabular-nums text-text transition-colors duration-150 ease-out active:bg-bg-muted"
          aria-label="Decimal point"
        >
          .
        </button>
        <button
          type="button"
          onClick={() => pressKey("0")}
          className="h-12 rounded-md border border-border bg-bg text-[17px] font-medium tabular-nums text-text transition-colors duration-150 ease-out active:bg-bg-muted"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => pressKey("back")}
          className="flex h-12 items-center justify-center rounded-md border border-border bg-bg text-text-muted transition-colors duration-150 ease-out active:bg-bg-muted"
          aria-label="Backspace"
        >
          <Delete className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-1.5">
        <span className="block text-[12px] font-medium text-text-muted">
          Category {categoryId ? "" : "· optional"}
        </span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Category">
          {typeCategories.map((category) => {
            const Icon = resolveIcon(category.icon);
            const selected = categoryId === category.id;
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setCategoryId(selected ? null : category.id)}
                className={
                  selected
                    ? "inline-flex min-h-11 items-center gap-1.5 rounded-md border border-accent bg-accent/5 px-3 text-[13px] font-medium text-text transition-colors duration-150 ease-out md:min-h-8 md:py-1"
                    : "inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border px-3 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:min-h-8 md:py-1"
                }
              >
                <Icon
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                  style={{ color: areaColorVar(category.color) }}
                  aria-hidden="true"
                />
                {category.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={ids.date}>Date</Label>
          <Input
            id={ids.date}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.note}>Note</Label>
          <Input
            id={ids.note}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="e.g. Lunch with team"
            maxLength={200}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={ids.account}>Account</Label>
          <NativeSelect
            id={ids.account}
            value={account}
            onChange={(event) => setAccount(event.target.value)}
            className="w-[120px]"
          >
            {ACCOUNTS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
          {amount ? (
            <button
              type="button"
              onClick={() => pressKey("clear")}
              className="hidden h-8 items-center text-[12px] text-text-muted underline-offset-4 hover:text-text hover:underline md:inline-flex"
            >
              Clear
            </button>
          ) : (
            <span className="hidden items-center gap-1.5 text-[12px] text-text-muted md:inline-flex">
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Press n to focus, Enter to save
            </span>
          )}
          <Button type="submit" disabled={pending} className="min-w-[132px]">
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {pending ? "Saving…" : type === "income" ? "Add income" : "Add expense"}
          </Button>
        </div>
      </div>

      {error ? (
        <p id={ids.error} role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
