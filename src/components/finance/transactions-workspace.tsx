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
import { deleteTransactionAction, restoreTransactionAction } from "@/app/(lifeos)/finance/actions";
import { QuickAddTransaction } from "./quick-add-transaction";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { TransactionFilters, type TransactionFilterValues } from "./transaction-filters";
import { TransactionRowItem } from "./transaction-row";
import { Toast, useToast } from "./toast";
import type { CategoryOption, TransactionRow } from "./types";
import { groupTransactionsByDate } from "./utils";

export function TransactionsWorkspace({
  categories,
  transactions,
  today,
  currentMonth,
  filters,
  hasAnyTransactions,
  autoFocus = false,
}: {
  categories: CategoryOption[];
  transactions: TransactionRow[];
  today: string;
  currentMonth: string;
  filters: TransactionFilterValues;
  hasAnyTransactions: boolean;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const { toast, show, dismiss } = useToast();
  const [removed, setRemoved] = React.useState<Set<string>>(() => new Set());
  const [focusTick, setFocusTick] = React.useState(0);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [limit, setLimit] = React.useState(20);

  React.useEffect(() => {
    setRemoved(new Set());
  }, [transactions]);

  React.useEffect(() => {
    setLimit(20);
  }, [filters.month, filters.categoryId, filters.type, filters.q]);

  React.useEffect(() => {
    if (!autoFocus) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(max-width: 767px)").matches) setSheetOpen(true);
  }, [autoFocus]);

  const visible = transactions.filter((tx) => !removed.has(tx.id));
  const sliced = visible.slice(0, limit);
  const groups = groupTransactionsByDate(sliced, today);
  const hasNonMonthFilters =
    Boolean(filters.categoryId) || Boolean(filters.type) || Boolean(filters.q.trim());
  const totals = visible.reduce(
    (acc, tx) => {
      if (tx.type === "income") acc.income += tx.amountPaise;
      else acc.expense += tx.amountPaise;
      return acc;
    },
    { income: 0, expense: 0 },
  );

  function handleSaved(message: string) {
    show({ message });
    router.refresh();
  }

  function handleSheetSaved(message: string) {
    show({ message });
    setSheetOpen(false);
    router.refresh();
  }

  function openSheet() {
    setFocusTick((value) => value + 1);
    setSheetOpen(true);
  }

  async function handleDelete(tx: TransactionRow) {
    const result = await deleteTransactionAction(tx.id);
    if (!result.ok) {
      show({ message: result.error, tone: "error" });
      return;
    }
    const payload = result.data?.transaction;
    setRemoved((prev) => {
      const next = new Set(prev);
      next.add(tx.id);
      return next;
    });
    if (payload) {
      show({
        message: "Transaction deleted",
        actionLabel: "Undo",
        onAction: () => {
          void (async () => {
            const restored = await restoreTransactionAction(payload);
            if (!restored.ok) {
              show({ message: restored.error, tone: "error" });
              return;
            }
            setRemoved((prev) => {
              const next = new Set(prev);
              next.delete(tx.id);
              return next;
            });
            show({ message: "Transaction restored" });
            router.refresh();
          })();
        },
      });
    }
    router.refresh();
  }

  return (
    <div className="space-y-6 max-md:pb-16">
      <div className="hidden rounded-lg border border-border p-4 md:block md:p-5">
        <h3 className="mb-3 text-[14px] font-semibold text-text">Quick add</h3>
        <QuickAddTransaction
          categories={categories}
          today={today}
          focusTick={focusTick}
          autoFocus={autoFocus}
          idPrefix="inline-add"
          onSaved={handleSaved}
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
          today={today}
          focusTick={sheetOpen ? 1 : 0}
          idPrefix="sheet-add"
          onSaved={handleSheetSaved}
        />
      </ResponsiveSheet>

      <div className="space-y-4">
        <TransactionFilters categories={categories} currentMonth={currentMonth} initial={filters} />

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
            <div className="hidden border-t border-border md:block">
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
                        variant="table"
                        onRequestDelete={handleDelete}
                        onSaved={handleSaved}
                      />
                    ))}
                  </tbody>
                ))}
              </table>
            </div>

            <div className="space-y-5 md:hidden">
              {groups.map((group) => (
                <div key={group.date}>
                  <h3 className="mb-1 border-b border-border pb-1.5 text-[12px] font-medium text-text-muted">
                    {group.label}
                  </h3>
                  <ul className="divide-y divide-border/70">
                    {group.rows.map((tx) => (
                      <TransactionRowItem
                        key={tx.id}
                        tx={tx}
                        categories={categories}
                        variant="list"
                        onRequestDelete={handleDelete}
                        onSaved={handleSaved}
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

      <Toast
        toast={toast}
        onDismiss={dismiss}
        className="bottom-[calc(8.5rem+env(safe-area-inset-bottom))] md:bottom-6"
      />
    </div>
  );
}
