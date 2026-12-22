"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { NativeSelect } from "@/components/ui/input";
import {
  addDays,
  addMonths,
  endOfISOWeek,
  formatDayMonth,
  formatDayMonthWithWeekday,
  formatMonth,
  startOfISOWeek,
  toISOMonth,
} from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { CategoryOption } from "@/components/finance/types";
import { spendingHref, type SpendingView } from "./links";

const VIEWS: { value: SpendingView; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

const CHIP =
  "inline-flex min-h-11 items-center whitespace-nowrap rounded-md border px-2.5 text-[13px] font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-9";

function yearSuffix(date: string, today: string): boolean {
  return date.slice(0, 4) !== today.slice(0, 4);
}

function periodLabel(view: SpendingView, date: string, today: string): string {
  if (view === "day") {
    const base = formatDayMonthWithWeekday(date);
    return yearSuffix(date, today) ? `${base} ${date.slice(0, 4)}` : base;
  }
  if (view === "week") {
    const start = startOfISOWeek(date);
    const end = endOfISOWeek(date);
    const crossesYear = start.slice(0, 4) !== end.slice(0, 4);
    const startLabel = formatDayMonth(start, {
      year: crossesYear || yearSuffix(start, today),
    });
    const endLabel = formatDayMonth(end, {
      year: crossesYear || yearSuffix(end, today),
    });
    return `${startLabel} – ${endLabel}`;
  }
  return formatMonth(toISOMonth(date));
}

function shiftDate(view: SpendingView, date: string, direction: 1 | -1): string {
  if (view === "day") return addDays(date, direction);
  if (view === "week") return addDays(date, direction * 7);
  return addMonths(date, direction);
}

export function SpendingControls({
  view,
  date,
  today,
  account,
  category,
  accounts,
  categories,
  showNoAccount,
}: {
  view: SpendingView;
  date: string;
  today: string;
  account: string;
  category: string;
  accounts: { id: string; name: string }[];
  categories: CategoryOption[];
  showNoAccount: boolean;
}) {
  const router = useRouter();
  const base = { view, date, account, category };
  const prevDate = shiftDate(view, date, -1);
  const nextDate = shiftDate(view, date, 1);
  const label = periodLabel(view, date, today);

  const accountOptions: { value: string; label: string }[] = [
    { value: "", label: "All accounts" },
    ...accounts.map((item) => ({ value: item.id, label: item.name })),
    ...(showNoAccount ? [{ value: "none", label: "No account" }] : []),
  ];

  return (
    <div className="mb-8 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <nav
          aria-label="Spending view"
          className="inline-flex rounded-md border border-border bg-bg-muted p-0.5"
        >
          {VIEWS.map((item) => {
            const active = item.value === view;
            return (
              <Link
                key={item.value}
                href={spendingHref({ ...base, view: item.value })}
                aria-current={active ? "page" : undefined}
                scroll={false}
                className={cn(
                  "inline-flex h-11 items-center rounded-[5px] border px-3 text-[13px] font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-9",
                  active
                    ? "border-border bg-bg text-text"
                    : "border-transparent text-text-muted hover:text-text",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <Link
          href={spendingHref({ ...base, date: today })}
          scroll={false}
          className="inline-flex h-11 items-center rounded-md px-2 text-[12px] font-medium text-text-muted underline-offset-4 transition-colors duration-150 ease-out hover:text-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-9"
        >
          Today
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <div className="flex min-w-0 items-center gap-1">
          <Link
            href={spendingHref({ ...base, date: prevDate })}
            scroll={false}
            aria-label={`Previous ${view}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-8 lg:w-8"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <span
            aria-live="polite"
            className="min-w-0 whitespace-nowrap px-0.5 text-[14px] font-medium tabular-nums text-text"
          >
            {label}
          </span>
          <Link
            href={spendingHref({ ...base, date: nextDate })}
            scroll={false}
            aria-label={`Next ${view}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-8 lg:w-8"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
        <label className="ml-auto flex min-w-0 items-center gap-2 text-[12px] text-text-muted">
          <span className="shrink-0">Category</span>
          <NativeSelect
            value={category}
            onChange={(event) => {
              const value = event.target.value;
              router.push(spendingHref({ ...base, category: value }), { scroll: false });
            }}
            className="h-11 w-auto max-w-[180px] min-w-0 lg:h-9"
          >
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Account filter">
        {accountOptions.map((option) => {
          const active = option.value === account;
          return (
            <Link
              key={option.value || "all"}
              href={spendingHref({ ...base, account: option.value })}
              scroll={false}
              aria-current={active ? "true" : undefined}
              className={cn(
                CHIP,
                active
                  ? "border-accent/40 bg-accent/5 text-text"
                  : "border-border bg-bg text-text hover:bg-bg-subtle",
              )}
            >
              {option.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
