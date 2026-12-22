"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { addMonthsToMonth, formatMonth, formatMonthShort } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { AccountOption, CategoryOption, FinType } from "./types";
import { CategoryIcon } from "./category-icon";

export type TransactionFilterValues = {
  month: string; // "all" or "YYYY-MM"
  categoryId: string;
  type: "" | FinType;
  accountId: string;
  q: string;
};

const CHIP =
  "inline-flex h-11 items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-9";

function monthChipLabel(month: string, currentMonth: string): string {
  if (month === "all") return "All months";
  const sameYear = month.slice(0, 4) === currentMonth.slice(0, 4);
  return sameYear ? formatMonthShort(month) : formatMonth(month, "short");
}

export function TransactionFilters({
  categories,
  accounts,
  currentMonth,
  initial,
}: {
  categories: CategoryOption[];
  accounts: AccountOption[];
  currentMonth: string;
  initial: TransactionFilterValues;
}) {
  const router = useRouter();
  const [values, setValues] = React.useState<TransactionFilterValues>(initial);
  const [searchText, setSearchText] = React.useState(initial.q);
  const [searchOpen, setSearchOpen] = React.useState(Boolean(initial.q));
  const lastAppliedQ = React.useRef(initial.q);
  const valuesRef = React.useRef(values);
  const searchRef = React.useRef<HTMLInputElement>(null);
  valuesRef.current = values;

  React.useEffect(() => {
    setValues(initial);
    if (initial.q !== lastAppliedQ.current) {
      lastAppliedQ.current = initial.q;
      setSearchText(initial.q);
    }
    if (initial.q) setSearchOpen(true);
  }, [initial]);

  const apply = React.useCallback(
    (next: TransactionFilterValues) => {
      const params = new URLSearchParams();
      if (next.month !== currentMonth) params.set("month", next.month);
      if (next.categoryId) params.set("category", next.categoryId);
      if (next.type) params.set("type", next.type);
      if (next.accountId) params.set("accountId", next.accountId);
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

  function openSearch() {
    setSearchOpen(true);
    window.requestAnimationFrame(() => searchRef.current?.focus());
  }

  function closeSearch() {
    setSearchText("");
    setSearchOpen(false);
    if (values.q) update({ q: "" });
  }

  function clearAll() {
    const next: TransactionFilterValues = {
      month: currentMonth,
      categoryId: "",
      type: "",
      accountId: "",
      q: "",
    };
    setValues(next);
    setSearchText("");
    setSearchOpen(false);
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

  const expenseCategories = categories.filter((category) => category.type === "expense");
  const incomeCategories = categories.filter((category) => category.type === "income");
  const selectedCategory = categories.find((category) => category.id === values.categoryId);
  const activeAccounts = accounts.filter((account) => !account.archived);
  const selectedAccount = accounts.find((account) => account.id === values.accountId);

  const monthActive = values.month !== currentMonth;
  const typeActive = Boolean(values.type);
  const categoryActive = Boolean(values.categoryId);
  const accountActive = Boolean(values.accountId);
  const qActive = Boolean(values.q.trim());
  const hasActiveFilters = monthActive || typeActive || categoryActive || accountActive || qActive;

  const monthLabel = monthChipLabel(values.month, currentMonth);
  const typeLabel = values.type === "expense" ? "Expense" : values.type === "income" ? "Income" : "Type";
  const categoryLabel = selectedCategory?.name ?? "Category";
  const accountLabel = selectedAccount?.name ?? "Account";

  const activeChips: { key: string; label: string; value: string; onRemove: () => void }[] = [];
  if (monthActive) {
    activeChips.push({
      key: "month",
      label: "Month",
      value: values.month === "all" ? "All months" : formatMonth(values.month, "short"),
      onRemove: () => update({ month: currentMonth }),
    });
  }
  if (typeActive) {
    activeChips.push({
      key: "type",
      label: "Type",
      value: values.type === "expense" ? "Expense" : "Income",
      onRemove: () => update({ type: "" }),
    });
  }
  if (categoryActive) {
    activeChips.push({
      key: "category",
      label: "Category",
      value: selectedCategory?.name ?? "Selected",
      onRemove: () => update({ categoryId: "" }),
    });
  }
  if (accountActive) {
    activeChips.push({
      key: "account",
      label: "Account",
      value: selectedAccount?.name ?? "Selected",
      onRemove: () => update({ accountId: "" }),
    });
  }
  if (qActive) {
    activeChips.push({
      key: "q",
      label: "Search",
      value: `“${values.q.trim()}”`,
      onRemove: () => {
        setSearchText("");
        setSearchOpen(false);
        update({ q: "" });
      },
    });
  }

  function menuItemClass(selected: boolean) {
    return cn(
      "min-h-11 justify-between pl-2.5 pr-2 lg:min-h-9",
      selected && "bg-bg-subtle font-medium text-text",
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 md:flex-nowrap md:gap-2">
        <div className="flex min-w-0 items-center gap-1.5 md:gap-2">
          {/* Month chip */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Filter by month, currently ${monthLabel}`}
                className={cn(
                  CHIP,
                  "min-w-0",
                  monthActive
                    ? "border-accent/40 bg-accent/5 text-text"
                    : "border-border bg-bg text-text hover:bg-bg-subtle",
                )}
              >
                <span className="truncate">{monthLabel}</span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 w-[200px] overflow-y-auto">
              <DropdownMenuLabel>Month</DropdownMenuLabel>
              <DropdownMenuItem
                className={menuItemClass(values.month === "all")}
                onSelect={() => update({ month: "all" })}
              >
                All months
                {values.month === "all" ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                ) : null}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {monthOptions.map((month) => (
                <DropdownMenuItem
                  key={month}
                  className={menuItemClass(values.month === month)}
                  onSelect={() => update({ month })}
                >
                  {formatMonth(month, "short")}
                  {values.month === month ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Type chip */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Filter by type, currently ${typeLabel}`}
                className={cn(
                  CHIP,
                  "min-w-0",
                  typeActive
                    ? "border-accent/40 bg-accent/5 text-text"
                    : "border-border bg-bg text-text hover:bg-bg-subtle",
                )}
              >
                <span className="truncate">{typeLabel}</span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[150px]">
              <DropdownMenuLabel>Type</DropdownMenuLabel>
              {[
                { value: "" as const, label: "All types" },
                { value: "expense" as const, label: "Expense" },
                { value: "income" as const, label: "Income" },
              ].map((option) => (
                <DropdownMenuItem
                  key={option.label}
                  className={menuItemClass(values.type === option.value)}
                  onSelect={() => update({ type: option.value })}
                >
                  {option.label}
                  {values.type === option.value ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Category chip */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Filter by category, currently ${categoryLabel}`}
                className={cn(
                  CHIP,
                  "min-w-0",
                  categoryActive
                    ? "border-accent/40 bg-accent/5 text-text"
                    : "border-border bg-bg text-text hover:bg-bg-subtle",
                )}
              >
                {selectedCategory ? (
                  <CategoryIcon
                    name={selectedCategory.name}
                    icon={selectedCategory.icon}
                    color={selectedCategory.color}
                    size="xs"
                    className="h-4 w-4"
                  />
                ) : null}
                <span className="truncate">{categoryLabel}</span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 w-[220px] overflow-y-auto">
              <DropdownMenuLabel>Category</DropdownMenuLabel>
              <DropdownMenuItem
                className={menuItemClass(!values.categoryId)}
                onSelect={() => update({ categoryId: "" })}
              >
                All categories
                {!values.categoryId ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                ) : null}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {expenseCategories.length > 0 ? (
                <DropdownMenuLabel>Expense</DropdownMenuLabel>
              ) : null}
              {expenseCategories.map((category) => (
                <DropdownMenuItem
                  key={category.id}
                  className={menuItemClass(values.categoryId === category.id)}
                  onSelect={() => update({ categoryId: category.id })}
                >
                  <CategoryIcon
                    name={category.name}
                    icon={category.icon}
                    color={category.color}
                    size="xs"
                  />
                  <span className="min-w-0 flex-1 truncate">{category.name}</span>
                  {values.categoryId === category.id ? (
                    <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              ))}
              {incomeCategories.length > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Income</DropdownMenuLabel>
                </>
              ) : null}
              {incomeCategories.map((category) => (
                <DropdownMenuItem
                  key={category.id}
                  className={menuItemClass(values.categoryId === category.id)}
                  onSelect={() => update({ categoryId: category.id })}
                >
                  <CategoryIcon
                    name={category.name}
                    icon={category.icon}
                    color={category.color}
                    size="xs"
                  />
                  <span className="min-w-0 flex-1 truncate">{category.name}</span>
                  {values.categoryId === category.id ? (
                    <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Account chip */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Filter by account, currently ${accountLabel}`}
                className={cn(
                  CHIP,
                  "min-w-0",
                  accountActive
                    ? "border-accent/40 bg-accent/5 text-text"
                    : "border-border bg-bg text-text hover:bg-bg-subtle",
                )}
              >
                <span className="truncate">{accountLabel}</span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 w-[200px] overflow-y-auto">
              <DropdownMenuLabel>Account</DropdownMenuLabel>
              <DropdownMenuItem
                className={menuItemClass(!values.accountId)}
                onSelect={() => update({ accountId: "" })}
              >
                All accounts
                {!values.accountId ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                ) : null}
              </DropdownMenuItem>
              {activeAccounts.length > 0 ? <DropdownMenuSeparator /> : null}
              {activeAccounts.map((account) => (
                <DropdownMenuItem
                  key={account.id}
                  className={menuItemClass(values.accountId === account.id)}
                  onSelect={() => update({ accountId: account.id })}
                >
                  <span className="min-w-0 flex-1 truncate">{account.name}</span>
                  {values.accountId === account.id ? (
                    <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {searchOpen ? (
          <div className="relative flex min-w-0 basis-full items-center md:ml-auto md:max-w-[260px] md:basis-auto md:flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              aria-label="Search notes and accounts"
              type="search"
              placeholder="Search notes, accounts…"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  closeSearch();
                }
              }}
              className="h-11 pl-8 pr-10 text-[13px] lg:h-9 [&::-webkit-search-cancel-button]:hidden"
            />
            <button
              type="button"
              aria-label="Close search"
              onClick={closeSearch}
              className="absolute right-0.5 flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-label="Search transactions"
            onClick={openSearch}
            className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-bg text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-9 lg:w-9"
          >
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {hasActiveFilters ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Remove ${chip.label} filter: ${chip.value}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-bg-subtle pl-2.5 pr-1.5 text-[12px] text-text transition-colors duration-150 ease-out hover:bg-bg-muted lg:h-8"
            >
              <span className="text-text-muted">{chip.label}</span>
              <span className="max-w-[140px] truncate font-medium">{chip.value}</span>
              <X className="h-3.5 w-3.5 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ))}
          {activeChips.length > 1 ? (
            <button
              type="button"
              onClick={clearAll}
              className="ml-0.5 inline-flex h-10 items-center px-1.5 text-[12px] text-text-muted transition-colors duration-150 ease-out hover:text-text lg:h-8"
            >
              Clear all
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
