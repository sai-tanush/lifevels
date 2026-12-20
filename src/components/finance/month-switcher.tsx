"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addMonthsToMonth, formatMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";

export function MonthSwitcher({
  month,
  currentMonth,
  basePath,
  className,
}: {
  month: string;
  currentMonth: string;
  basePath: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const prev = addMonthsToMonth(month, -1);
  const next = addMonthsToMonth(month, 1);

  function hrefFor(target: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("month", target);
    return `${basePath}?${params.toString()}`;
  }

  function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("month", value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Link
        href={hrefFor(prev)}
        aria-label={`Previous month: ${formatMonth(prev)}`}
        className="flex h-11 w-10 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:h-8 md:w-8"
      >
        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </Link>
      <label className="relative">
        <span className="sr-only">Month</span>
        <input
          type="month"
          value={month}
          onChange={onChange}
          className="h-11 w-[132px] min-w-0 rounded-md border border-border bg-bg px-2 text-[12px] font-medium text-text transition-colors duration-150 ease-out hover:border-text-muted/40 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 md:h-8 md:w-auto md:min-w-[148px] md:px-3 md:text-[13px]"
        />
      </label>
      <Link
        href={hrefFor(next)}
        aria-label={`Next month: ${formatMonth(next)}`}
        className="flex h-11 w-10 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:h-8 md:w-8"
      >
        <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </Link>
      {month !== currentMonth ? (
        <Link
          href={hrefFor(currentMonth)}
          className="ml-0.5 inline-flex h-11 shrink-0 items-center whitespace-nowrap text-[12px] font-medium text-text-muted underline-offset-4 hover:text-text hover:underline md:ml-1 md:h-8"
        >
          This month
        </Link>
      ) : null}
    </div>
  );
}
