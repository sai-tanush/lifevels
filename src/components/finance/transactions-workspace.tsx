"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ShowMore } from "@/components/lifeos/show-more";
import { formatMonth } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import {
  createTransactionAction,
  deleteTransactionAction,
  restoreTransactionAction,
  updateTransactionAction,
} from "@/app/(lifeos)/finance/actions";
import { QuickAddTransaction, type QuickAddDraft } from "./quick-add-transaction";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { TransactionFilters, type TransactionFilterValues } from "./transaction-filters";
import { TransactionRowItem, type TransactionDraft } from "./transaction-row";
import { useToast } from "@/components/lifeos/toast";
import type { AccountOption, CategoryOption, TransactionRow } from "./types";
import { groupTransactionsByDate } from "./utils";

function sortRows(rows: TransactionRow[]): TransactionRow[] {
  return [...rows].sort((a, b) => b.date.localeCompare(a.date));
}

function matchesFilters(draft: TransactionDraft, filters: TransactionFilterValues): boolean {
  if (filters.month !== "all" && draft.date.slice(0, 7) !== filters.month) return false;
  if (filters.categoryId && draft.categoryId !== filters.categoryId) return false;
  if (filters.type && draft.type !== filters.type) return false;
  if (filters.accountId && draft.accountId !== filters.accountId) return false;
  const query = filters.q.trim().toLowerCase();
  if (query) {
    const haystack = `${draft.note ?? ""} ${draft.account ?? ""}`.toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return true;
}

export function TransactionsWorkspace({
  categories,
  accounts,
  transactions,
  today,
  currentMonth,
  filters,
  hasAnyTransactions,
  autoFocus = false,
}: {
  categories: CategoryOption[];
  accounts: AccountOption[];
  transactions: TransactionRow[];
  today: string;
  currentMonth: string;
  filters: TransactionFilterValues;
  hasAnyTransactions: boolean;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = React.useState<TransactionRow[]>(transactions);
  const tempIdRef = React.useRef(0);
  const [focusTick, setFocusTick] = React.useState(0);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [limit, setLimit] = React.useState(20);

  React.useEffect(() => {
    setRows(transactions);
  }, [transactions]);

  React.useEffect(() => {
    setLimit(20);
  }, [filters.month, filters.categoryId, filters.type, filters.accountId, filters.q]);

  React.useEffect(() => {
    if (!autoFocus) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(max-width: 767px)").matches) setSheetOpen(true);
  }, [autoFocus]);

  const visible = rows;
  const sliced = visible.slice(0, limit);
  const groups = groupTransactionsByDate(sliced, today);
  const hasNonMonthFilters =
    Boolean(filters.categoryId) ||
    Boolean(filters.type) ||
    Boolean(filters.accountId) ||
    Boolean(filters.q.trim());
  const totals = visible.reduce(
    (acc, tx) => {
      if (tx.type === "income") acc.income += tx.amountPaise;
      else acc.expense += tx.amountPaise;
      return acc;
    },
    { income: 0, expense: 0 },
  );

  function handleSaved(message: string) {
    toast.success(message, { placement: "raised" });
    router.refresh();
  }

  function handleSheetSaved(message: string) {
    toast.success(message, { placement: "raised" });
    setSheetOpen(false);
    router.refresh();
  }

  function openSheet() {
    setFocusTick((value) => value + 1);
    setSheetOpen(true);
  }

  async function handleCreate(draft: QuickAddDraft): Promise<{ ok: true } | { ok: false; error: string }> {
    const category = draft.categoryId
      ? categories.find((item) => item.id === draft.categoryId)
      : undefined;
    const account = draft.accountId
      ? accounts.find((item) => item.id === draft.accountId)
      : undefined;
    const pocket = account?.pockets.find((item) => item.id === draft.pocketId);
    const optimisticRow: TransactionRow = {
      id: `temp-${tempIdRef.current++}`,
      date: draft.date,
      amountPaise: draft.amountPaise,
      type: draft.type,
      categoryId: draft.categoryId,
      account: account?.name ?? draft.account,
      accountId: draft.accountId,
      pocketId: draft.pocketId,
      pocketName: pocket?.name ?? null,
      note: draft.note,
      recurringId: null,
      categoryName: category?.name ?? null,
      categoryColor: category?.color ?? null,
      categoryIcon: category?.icon ?? null,
    };
    const showOptimistic = matchesFilters(draft, filters);
    if (showOptimistic) {
      setRows((prev) => sortRows([optimisticRow, ...prev]));
    }
    let result: Awaited<ReturnType<typeof createTransactionAction>>;
    try {
      result = await createTransactionAction(draft);
    } catch {
      result = { ok: false, error: "Could not save the transaction." };
    }
    if (!result.ok) {
      if (showOptimistic) {
        setRows((prev) => prev.filter((row) => row.id !== optimisticRow.id));
      }
      return { ok: false, error: result.error };
    }
    if (showOptimistic) {
      const realId = result.data?.id;
      setRows((prev) =>
        prev.map((row) =>
          row.id === optimisticRow.id && realId ? { ...row, id: realId } : row,
        ),
      );
    }
    return { ok: true };
  }

  function handleUpdate(tx: TransactionRow, values: TransactionDraft) {
    const category = values.categoryId
      ? categories.find((item) => item.id === values.categoryId)
      : undefined;
    const account = values.accountId
      ? accounts.find((item) => item.id === values.accountId)
      : undefined;
    const pocket = account?.pockets.find((item) => item.id === values.pocketId);
    const optimisticRow: TransactionRow = {
      ...tx,
      date: values.date,
      amountPaise: values.amountPaise,
      type: values.type,
      categoryId: values.categoryId,
      account: account?.name ?? values.account,
      accountId: values.accountId,
      pocketId: values.pocketId,
      pocketName: pocket?.name ?? null,
      note: values.note,
      categoryName: category?.name ?? null,
      categoryColor: category?.color ?? null,
      categoryIcon: category?.icon ?? null,
    };
    setRows((prev) =>
      prev.map((row) => (row.id === tx.id ? optimisticRow : row)),
    );
    void (async () => {
      try {
        const result = await updateTransactionAction(tx.id, values);
        if (!result.ok) {
          setRows((prev) => prev.map((row) => (row.id === tx.id ? tx : row)));
          toast.error(result.error, { placement: "raised" });
          return;
        }
      } catch {
        setRows((prev) => prev.map((row) => (row.id === tx.id ? tx : row)));
        toast.error("Could not save the transaction.", { placement: "raised" });
        return;
      }
      toast.success("Transaction saved", { placement: "raised" });
      router.refresh();
    })();
  }

  async function handleDelete(tx: TransactionRow) {
    const index = rows.findIndex((row) => row.id === tx.id);
    setRows((prev) => prev.filter((row) => row.id !== tx.id));
    let result: Awaited<ReturnType<typeof deleteTransactionAction>>;
    try {
      result = await deleteTransactionAction(tx.id);
    } catch {
      result = { ok: false, error: "Could not delete the transaction." };
    }
    if (!result.ok) {
      setRows((prev) => {
        if (prev.some((row) => row.id === tx.id)) return prev;
        const next = [...prev];
        next.splice(index >= 0 ? index : 0, 0, tx);
        return next;
      });
      toast.error(result.error, { placement: "raised" });
      return;
    }
    const payload = result.data?.transaction;
    if (payload) {
      toast.undo(
        "Transaction deleted",
        () => {
          void (async () => {
            setRows((prev) => {
              if (prev.some((row) => row.id === tx.id)) return prev;
              return sortRows([tx, ...prev]);
            });
            let restored: Awaited<ReturnType<typeof restoreTransactionAction>>;
            try {
              restored = await restoreTransactionAction(payload);
            } catch {
              restored = { ok: false, error: "Could not restore the transaction." };
            }
            if (!restored.ok) {
              setRows((prev) => prev.filter((row) => row.id !== tx.id));
              toast.error(restored.error, { placement: "raised" });
              return;
            }
            toast.success("Transaction restored", { placement: "raised" });
            router.refresh();
          })();
        },
        { placement: "raised" },
      );
    }
    router.refresh();
  }

  return (
    <div className="space-y-6 max-md:pb-16">
      <div className="hidden rounded-lg border border-border p-4 md:block md:p-5">
        <h2 className="mb-3 text-[14px] font-semibold text-text">Quick add</h2>
        <QuickAddTransaction
          categories={categories}
          accounts={accounts}
          today={today}
          focusTick={focusTick}
          autoFocus={autoFocus}
          idPrefix="inline-add"
          onSaved={handleSaved}
          onCreate={handleCreate}
        />
      </div>

      <ResponsiveSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (open) setFocusTick((value) => value + 1);
        }}
        title="Add transaction"
        description="Log money in or out."
      >
        <QuickAddTransaction
          categories={categories}
          accounts={accounts}
          today={today}
          focusTick={sheetOpen ? 1 : 0}
          idPrefix="sheet-add"
          onSaved={handleSheetSaved}
          onCreate={handleCreate}
        />
      </ResponsiveSheet>

      <div className="space-y-4">
        <TransactionFilters
          categories={categories}
          accounts={accounts}
          currentMonth={currentMonth}
          initial={filters}
        />

        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[12px] text-text-muted">
          <p>
            <span className="tabular-nums text-text">{visible.length}</span> transaction
            {visible.length === 1 ? "" : "s"}
          </p>
          {visible.length > 0 ? (
            <p className="tabular-nums">
              In {formatINR(totals.income)} · Out {formatINR(totals.expense)}
            </p>
          ) : null}
        </div>

        {visible.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={
              !hasAnyTransactions
                ? "No transactions yet."
                : hasNonMonthFilters
                  ? "No transactions match these filters."
                  : filters.month !== "all"
                    ? `No transactions in ${formatMonth(filters.month)}.`
                    : "No transactions in this view."
            }
            action={
              !hasAnyTransactions ? (
                <Button type="button" variant="outline" size="sm" onClick={openSheet}>
                  Add transaction
                </Button>
              ) : hasNonMonthFilters ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/finance/transactions">Clear filters</Link>
                </Button>
              ) : filters.month !== "all" ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/finance/transactions?month=all">View all months</Link>
                </Button>
              ) : (
                <Button type="button" variant="outline" size="sm" onClick={openSheet}>
                  Add transaction
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="hidden min-w-0 overflow-x-auto border-t border-border md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="text-[12px] text-text-muted">
                    <th scope="col" className="px-2 py-2 font-medium">
                      Category
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      Note
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      Account
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      Amount
                    </th>
                    <th scope="col" className="w-[84px] px-2 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                {groups.map((group) => (
                  <tbody
                    key={group.date}
                    className="divide-y divide-border/70 border-t border-border"
                  >
                    <tr>
                      <th
                        colSpan={5}
                        scope="colgroup"
                        className="px-2 pb-1.5 pt-3 text-left text-[12px] font-medium text-text-muted"
                      >
                        {group.label}
                      </th>
                    </tr>
                    {group.rows.map((tx) => (
                      <TransactionRowItem
                        key={tx.id}
                        tx={tx}
                        categories={categories}
                        accounts={accounts}
                        variant="table"
                        onRequestDelete={handleDelete}
                        onUpdate={handleUpdate}
                      />
                    ))}
                  </tbody>
                ))}
              </table>
            </div>

            <div className="space-y-5 md:hidden">
              {groups.map((group) => (
                <div key={group.date}>
                  <h2 className="mb-1 border-b border-border pb-1.5 text-[12px] font-medium text-text-muted">
                    {group.label}
                  </h2>
                  <ul className="divide-y divide-border/70">
                    {group.rows.map((tx) => (
                      <TransactionRowItem
                        key={tx.id}
                        tx={tx}
                        categories={categories}
                        accounts={accounts}
                        variant="list"
                        onRequestDelete={handleDelete}
                        onUpdate={handleUpdate}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <ShowMore
              shown={sliced.length}
              total={visible.length}
              onShowMore={() => setLimit((value) => value + 20)}
            />
          </>
        )}
      </div>

      <div className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 md:hidden">
        <Button
          type="button"
          onClick={openSheet}
          className="h-12 w-full shadow-[var(--shadow-popover)]"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Add transaction
        </Button>
      </div>

    </div>
  );
}
