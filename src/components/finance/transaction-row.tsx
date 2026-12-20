"use client";

import * as React from "react";
import { Check, Pencil, Repeat, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { areaColorVar } from "@/lib/area-colors";
import { formatDate } from "@/lib/dates";
import { resolveIcon } from "@/lib/icons";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import { updateTransactionAction } from "@/app/(lifeos)/finance/actions";
import type { CategoryOption, FinType, TransactionRow } from "./types";
import { ACCOUNTS, paiseToInput, sanitizeAmountInput } from "./utils";

function shortDate(date: string): string {
  return formatDate(date).replace(/\s\d{4}$/, "");
}

export function TransactionRowItem({
  tx,
  categories,
  variant,
  onRequestDelete,
  onSaved,
}: {
  tx: TransactionRow;
  categories: CategoryOption[];
  variant: "table" | "list";
  onRequestDelete: (tx: TransactionRow) => void;
  onSaved: (message: string) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const Icon = resolveIcon(tx.categoryIcon);
  const isIncome = tx.type === "income";

  const categoryLabel = tx.categoryName ?? "Uncategorized";
  const amountLabel = `${isIncome ? "+" : "−"}${formatINR(tx.amountPaise)}`;

  const categoryNode = (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px]"
        style={{
          backgroundColor: `color-mix(in srgb, ${areaColorVar(tx.categoryColor ?? undefined)} 16%, transparent)`,
        }}
        aria-hidden="true"
      >
        <Icon
          className="h-3 w-3"
          strokeWidth={1.75}
          style={{ color: areaColorVar(tx.categoryColor ?? undefined) }}
        />
      </span>
      <span
        className={
          categoryLabel === "Uncategorized" ? "truncate text-text-muted" : "truncate text-text"
        }
      >
        {categoryLabel}
      </span>
    </span>
  );

  const amountNode = (
    <span
      className={
        isIncome
          ? "whitespace-nowrap text-[13px] font-medium tabular-nums text-success"
          : "whitespace-nowrap text-[13px] font-medium tabular-nums text-text"
      }
    >
      {amountLabel}
    </span>
  );

  const finishEdit = (message: string) => {
    setEditing(false);
    onSaved(message);
  };

  if (variant === "table") {
    if (editing) {
      return (
        <tr>
          <td colSpan={6} className="px-2 py-3">
            <EditTransactionForm
              tx={tx}
              categories={categories}
              onCancel={() => setEditing(false)}
              onSaved={finishEdit}
            />
          </td>
        </tr>
      );
    }
    return (
      <tr
        className="cursor-text transition-colors duration-150 ease-out hover:bg-bg-subtle"
        onClick={() => setEditing(true)}
      >
        <td
          className="whitespace-nowrap px-2 py-2.5 text-[12px] tabular-nums text-text-muted"
          title={formatDate(tx.date)}
        >
          {shortDate(tx.date)}
        </td>
        <td className="max-w-[180px] px-2 py-2.5 text-[13px]">{categoryNode}</td>
        <td className="max-w-0 px-2 py-2.5 text-[13px]">
          <span className="flex items-center gap-1.5">
            <span className={tx.note ? "truncate text-text" : "text-text-muted"}>
              {tx.note || "—"}
            </span>
            {tx.recurringId ? (
              <Repeat
                className="h-3 w-3 shrink-0 text-text-muted"
                strokeWidth={1.75}
                aria-label="Recurring"
              />
            ) : null}
          </span>
        </td>
        <td className="whitespace-nowrap px-2 py-2.5 text-[12px] text-text-muted">
          {tx.account || "—"}
        </td>
        <td className="whitespace-nowrap px-2 py-2.5 text-right">{amountNode}</td>
        <td className="px-2 py-2.5">
          <div className="flex items-center justify-end gap-0.5">
            <button
              type="button"
              aria-label={`Edit ${categoryLabel} transaction`}
              onClick={(event) => {
                event.stopPropagation();
                setEditing(true);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:h-8 md:w-8"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Delete ${categoryLabel} transaction`}
              onClick={(event) => {
                event.stopPropagation();
                onRequestDelete(tx);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger md:h-8 md:w-8"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  if (editing) {
    return (
      <li className="py-3">
        <EditTransactionForm
          tx={tx}
          categories={categories}
          onCancel={() => setEditing(false)}
          onSaved={finishEdit}
        />
      </li>
    );
  }

  return (
    <li className="flex items-center gap-1 py-0.5">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="min-h-11 min-w-0 flex-1 rounded-md px-1 py-2 text-left transition-colors duration-150 ease-out hover:bg-bg-subtle active:bg-bg-subtle"
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 text-[13.5px]">{categoryNode}</span>
          {amountNode}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-text-muted">
          <span className="shrink-0 tabular-nums">{shortDate(tx.date)}</span>
          {tx.note ? <span className="truncate">· {tx.note}</span> : null}
          {tx.account ? <span className="shrink-0">· {tx.account}</span> : null}
          {tx.recurringId ? (
            <Repeat className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-label="Recurring" />
          ) : null}
        </span>
      </button>
      <button
        type="button"
        aria-label={`Delete ${categoryLabel} transaction`}
        onClick={() => onRequestDelete(tx)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </li>
  );
}

function EditTransactionForm({
  tx,
  categories,
  onCancel,
  onSaved,
}: {
  tx: TransactionRow;
  categories: CategoryOption[];
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const [amount, setAmount] = React.useState(paiseToInput(tx.amountPaise));
  const [type, setType] = React.useState<FinType>(tx.type);
  const [categoryId, setCategoryId] = React.useState(tx.categoryId ?? "");
  const [date, setDate] = React.useState(tx.date);
  const [account, setAccount] = React.useState(tx.account ?? "UPI");
  const [note, setNote] = React.useState(tx.note ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const typeCategories = categories.filter((category) => category.type === type);

  React.useEffect(() => {
    if (categoryId && !typeCategories.some((category) => category.id === categoryId)) {
      setCategoryId("");
    }
  }, [type, categoryId, typeCategories]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPaise = parseRupeesToPaise(amount);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await updateTransactionAction(tx.id, {
      date,
      amountPaise,
      type,
      categoryId: categoryId || null,
      account: account || null,
      note: note.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSaved("Transaction saved");
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 rounded-md bg-bg-subtle p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[110px_112px_152px_132px_112px_minmax(0,1fr)] md:items-center">
        <Input
          aria-label="Amount in rupees"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(sanitizeAmountInput(event.target.value))}
          placeholder="Amount"
          required
        />
        <NativeSelect
          aria-label="Type"
          value={type}
          onChange={(event) => setType(event.target.value as FinType)}
        >
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </NativeSelect>
        <NativeSelect
          aria-label="Category"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="">Uncategorized</option>
          {typeCategories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </NativeSelect>
        <Input
          aria-label="Date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
        />
        <NativeSelect
          aria-label="Account"
          value={account}
          onChange={(event) => setAccount(event.target.value)}
        >
          <option value="">None</option>
          {ACCOUNTS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </NativeSelect>
        <Input
          aria-label="Note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Note"
          maxLength={200}
          className="col-span-2 md:col-span-1"
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? (
          <span role="alert" className="mr-auto text-[12px] text-danger">
            {error}
          </span>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
