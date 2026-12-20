"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input, NativeSelect } from "@/components/ui/input";
import { addMonthsToMonth, formatMonth } from "@/lib/dates";
import type { CategoryOption, FinType } from "./types";

export type TransactionFilterValues = {
  month: string; // "all" or "YYYY-MM"
  categoryId: string;
  type: "" | FinType;
  q: string;
};

export function TransactionFilters({
  categories,
  currentMonth,
  initial,
}: {
  categories: CategoryOption[];
  currentMonth: string;
  initial: TransactionFilterValues;
}) {
  const router = useRouter();
  const [values, setValues] = React.useState<TransactionFilterValues>(initial);
  const [searchText, setSearchText] = React.useState(initial.q);
  const lastAppliedQ = React.useRef(initial.q);
  const valuesRef = React.useRef(values);
  valuesRef.current = values;

  React.useEffect(() => {
    setValues(initial);
    if (initial.q !== lastAppliedQ.current) {
      lastAppliedQ.current = initial.q;
      setSearchText(initial.q);
    }
  }, [initial]);

  const apply = React.useCallback(
    (next: TransactionFilterValues) => {
      const params = new URLSearchParams();
      if (next.month !== currentMonth) params.set("month", next.month);
      if (next.categoryId) params.set("category", next.categoryId);
      if (next.type) params.set("type", next.type);
      if (next.q.trim()) params.set("q", next.q.trim());
      const query = params.toString();
      lastAppliedQ.current = next.q.trim();
      router.replace(query ? `/finance/transactions?${query}` : "/finance/transactions", {
        scroll: false,
      });
    },
    [currentMonth, router],
  );

  // Debounced search
  React.useEffect(() => {
    if (searchText === valuesRef.current.q) return;
    const timer = window.setTimeout(() => {
      const next = { ...valuesRef.current, q: searchText };
      setValues(next);
      apply(next);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchText, apply]);

  function update(patch: Partial<TransactionFilterValues>) {
    const next = { ...values, ...patch };
    setValues(next);
    apply(next);
  }

  const monthOptions = React.useMemo(() => {
    const options: string[] = [];
    for (let i = 0; i < 12; i += 1) options.push(addMonthsToMonth(currentMonth, -i));
    if (values.month !== "all" && !options.includes(values.month)) {
      options.push(values.month);
      options.sort().reverse();
    }
    return options;
  }, [currentMonth, values.month]);

  const hasActiveFilters =
    values.month !== currentMonth || !!values.categoryId || !!values.type || !!values.q;

  const incomeCategories = categories.filter((category) => category.type === "income");
  const expenseCategories = categories.filter((category) => category.type === "expense");

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[148px_160px_124px_minmax(0,1fr)] md:items-center">
        <NativeSelect
          aria-label="Filter by month"
          value={values.month}
          onChange={(event) => update({ month: event.target.value })}
          className="text-[13px]"
        >
          <option value="all">All months</option>
          {monthOptions.map((month) => (
            <option key={month} value={month}>
              {formatMonth(month, "short")}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by type"
          value={values.type}
          onChange={(event) => update({ type: event.target.value as "" | FinType })}
          className="text-[13px]"
        >
          <option value="">All types</option>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by category"
          value={values.categoryId}
          onChange={(event) => update({ categoryId: event.target.value })}
          className="text-[13px]"
        >
          <option value="">All categories</option>
          <optgroup label="Expense">
            {expenseCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Income">
            {incomeCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </optgroup>
        </NativeSelect>

        <div className="relative col-span-2 md:col-span-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Input
            aria-label="Search notes and accounts"
            type="search"
            placeholder="Search notes, accounts…"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            className="pl-8 text-[13px]"
          />
        </div>
      </div>
      {hasActiveFilters ? (
        <div className="flex items-center">
          <Link
            href="/finance/transactions"
            className="inline-flex items-center gap-1 text-[12px] text-text-muted transition-colors duration-150 ease-out hover:text-text"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Clear filters
          </Link>
        </div>
      ) : null}
    </div>
  );
}
