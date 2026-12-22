"use client";

import * as React from "react";
import { Check, Pencil, Repeat, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { formatINR } from "@/lib/money";
import type { AccountOption, CategoryOption, FinType, TransactionRow } from "./types";
import { paiseToInput, parseAmountToPaise } from "./utils";
import { CategoryIcon } from "./category-icon";
import { MoneyInput } from "./money-input";
import { AccountPicker } from "./accounts/account-picker";

export type TransactionDraft = {
  date: string;
  amountPaise: number;
  type: FinType;
  categoryId: string | null;
  account: string | null;
  accountId: string | null;
  pocketId: string | null;
  note: string | null;
};

export function TransactionRowItem({
  tx,
  categories,
  accounts,
  variant,
  onRequestDelete,
  onUpdate,
}: {
  tx: TransactionRow;
  categories: CategoryOption[];
  accounts: AccountOption[];
  variant: "table" | "list";
  onRequestDelete: (tx: TransactionRow) => void;
  onUpdate: (tx: TransactionRow, values: TransactionDraft) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const isIncome = tx.type === "income";

  const categoryLabel = tx.categoryName ?? "Uncategorized";
  const amountLabel = `${isIncome ? "+" : "−"}${formatINR(tx.amountPaise)}`;
  const accountLabel = [tx.account, tx.pocketName].filter(Boolean).join(" · ");

  const categoryNode = (
    <span className="flex min-w-0 items-center gap-2">
      <CategoryIcon
        name={tx.categoryName}
        icon={tx.categoryIcon}
        color={tx.categoryColor}
        size="sm"
      />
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

  const handleSubmitEdit = (values: TransactionDraft) => {
    setEditing(false);
    onUpdate(tx, values);
  };

  if (variant === "table") {
    if (editing) {
      return (
        <tr>
          <td colSpan={5} className="px-2 py-3">
            <EditTransactionForm
              tx={tx}
              categories={categories}
              accounts={accounts}
              onCancel={() => setEditing(false)}
              onSubmit={handleSubmitEdit}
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
          {accountLabel || "—"}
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
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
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
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger lg:h-8 lg:w-8"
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
          accounts={accounts}
          onCancel={() => setEditing(false)}
          onSubmit={handleSubmitEdit}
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
          <span className="min-w-0 text-[14px]">{categoryNode}</span>
          {amountNode}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-text-muted">
          {tx.note ? <span className="truncate">{tx.note}</span> : null}
          {tx.note && accountLabel ? <span className="shrink-0">·</span> : null}
          {accountLabel ? <span className="shrink-0">{accountLabel}</span> : null}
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
  accounts,
  onCancel,
  onSubmit,
}: {
  tx: TransactionRow;
  categories: CategoryOption[];
  accounts: AccountOption[];
  onCancel: () => void;
  onSubmit: (values: TransactionDraft) => void;
}) {
  const [amount, setAmount] = React.useState(paiseToInput(tx.amountPaise));
  const [type, setType] = React.useState<FinType>(tx.type);
  const [categoryId, setCategoryId] = React.useState(tx.categoryId ?? "");
  const [date, setDate] = React.useState(tx.date);
  const [accountId, setAccountId] = React.useState<string | null>(tx.accountId);
  const [pocketId, setPocketId] = React.useState<string | null>(tx.pocketId);
  const [note, setNote] = React.useState(tx.note ?? "");
  const [error, setError] = React.useState<string | null>(null);

  const typeCategories = categories.filter((category) => category.type === type);

  React.useEffect(() => {
    if (categoryId && !typeCategories.some((category) => category.id === categoryId)) {
      setCategoryId("");
    }
  }, [type, categoryId, typeCategories]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPaise = parseAmountToPaise(amount, true);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    setError(null);
    const selectedAccount = accounts.find((account) => account.id === accountId);
    onSubmit({
      date,
      amountPaise,
      type,
      categoryId: categoryId || null,
      account: selectedAccount?.name ?? (tx.accountId ? null : (tx.account ?? null)),
      accountId: selectedAccount ? selectedAccount.id : null,
      pocketId: selectedAccount ? pocketId : null,
      note: note.trim() || null,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 rounded-md bg-bg-subtle p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[110px_112px_152px_132px_112px_minmax(0,1fr)] md:items-center">
        <MoneyInput
          aria-label="Amount in rupees"
          allowMath
          value={amount}
          onChange={setAmount}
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
        <Input
          aria-label="Note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Note"
          maxLength={200}
          className="col-span-2 md:col-span-1"
        />
      </div>
      <div className="min-w-0 basis-[220px] sm:max-w-[440px]">
        <AccountPicker
          accounts={accounts}
          accountId={accountId}
          pocketId={pocketId}
          onChange={(next) => {
            setAccountId(next.accountId);
            setPocketId(next.pocketId);
          }}
          allowNone
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? (
          <span role="alert" className="mr-auto text-[12px] text-danger">
            {error}
          </span>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Cancel
        </Button>
        <Button type="submit" size="sm">
          <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Save
        </Button>
      </div>
    </form>
  );
}
