"use client";

import * as React from "react";
import Link from "next/link";
import { formatDate, formatDayMonth } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { spendingHref } from "./links";

export type MonthHeatmapDay = {
  date: string;
  totalPaise: number;
};

function rampFill(value: number, max: number, color: string): string {
  if (!(value > 0) || !(max > 0)) return "var(--bg-muted)";
  const ratio = value / max;
  if (ratio > 0.75) return color;
  const pct = ratio <= 0.25 ? 28 : ratio <= 0.5 ? 48 : 68;
  return `color-mix(in srgb, ${color} ${pct}%, var(--bg-muted))`;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const CELL_SIZE = "aspect-square w-full @min-[480px]:aspect-auto @min-[480px]:h-12";

export function SpendingMonthHeatmap({
  days,
  month,
  today,
  account,
  category,
}: {
  days: MonthHeatmapDay[];
  /** "YYYY-MM" */
  month: string;
  today: string;
  account: string;
  category: string;
}) {
  const [activeDate, setActiveDate] = React.useState<string | null>(null);
  const [year, monthNumber] = month.split("-").map(Number);

  const lead = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const totalCells = lead + days.length;
  const trail = (7 - (totalCells % 7)) % 7;
  const cells: { key: string; day: MonthHeatmapDay | null; column: number }[] = [];
  for (let i = 0; i < lead; i += 1) {
    cells.push({ key: `lead-${i}`, day: null, column: i % 7 });
  }
  days.forEach((day, index) => {
    cells.push({ key: day.date, day, column: (lead + index) % 7 });
  });
  for (let i = 0; i < trail; i += 1) {
    cells.push({ key: `trail-${i}`, day: null, column: (lead + days.length + i) % 7 });
  }

  const max = Math.max(0, ...days.map((day) => day.totalPaise));
  const total = days.reduce((sum, day) => sum + day.totalPaise, 0);
  const activeDays = days.filter((day) => day.totalPaise > 0).length;
  const peak = days.reduce<MonthHeatmapDay | null>(
    (best, day) => (day.totalPaise > (best?.totalPaise ?? 0) ? day : best),
    null,
  );

  const activeDay = activeDate ? days.find((day) => day.date === activeDate) : null;
  const activeCell = activeDate ? cells.find((cell) => cell.day?.date === activeDate) : null;
  const tooltipLeft = activeCell ? ((activeCell.column + 0.5) / 7) * 100 : 50;

  const summary =
    activeDays === 0
      ? `No spending recorded in ${month}.`
      : `${formatINR(total)} across ${activeDays} ${activeDays === 1 ? "day" : "days"}. Highest: ${
          peak ? `${formatDayMonth(peak.date)} (${formatINR(peak.totalPaise)})` : "—"
        }.`;

  return (
    <div className="relative min-w-0">
      {activeDay ? (
        <div
          role="status"
          className="pointer-events-none absolute bottom-full z-10 mb-1 w-max max-w-[160px] -translate-x-1/2 rounded-lg border border-border bg-popover px-3 py-2 text-[12px] leading-snug text-popover-foreground shadow-[var(--shadow-popover)] tabular-nums"
          style={{ left: `clamp(68px, ${tooltipLeft}%, calc(100% - 68px))` }}
        >
          <p className="font-medium text-text">{formatDate(activeDay.date)}</p>
          <p className="text-text-muted">
            {activeDay.totalPaise > 0 ? formatINR(activeDay.totalPaise) : "No spending"}
          </p>
        </div>
      ) : null}
      <div
        role="group"
        aria-label={`Daily spending heatmap for ${month}`}
        className="min-w-0"
      >
        <div className="mb-1 grid grid-cols-7 gap-[3px]" aria-hidden="true">
          {WEEKDAYS.map((weekday) => (
            <span key={weekday} className="text-center text-[11px] text-text-muted">
              {weekday.slice(0, 1)}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-[3px]">
          {cells.map((cell) => {
            if (!cell.day) {
              return <span key={cell.key} aria-hidden="true" className={CELL_SIZE} />;
            }
            const day = cell.day;
            if (day.date > today) {
              return (
                <span
                  key={cell.key}
                  aria-label={`${formatDate(day.date)}: upcoming`}
                  className={cn(
                    "relative flex items-start justify-start rounded-[2px] p-1 text-[11px] leading-none tabular-nums text-text-muted/45",
                    CELL_SIZE,
                  )}
                >
                  {Number(day.date.slice(8))}
                </span>
              );
            }
            const strong = max > 0 && day.totalPaise / max > 0.75;
            const label = `${formatDate(day.date)}: ${
              day.totalPaise > 0 ? formatINR(day.totalPaise) : "no spending"
            }`;
            return (
              <Link
                key={cell.key}
                href={spendingHref({ view: "day", date: day.date, account, category })}
                scroll={false}
                aria-label={label}
                onMouseEnter={() => setActiveDate(day.date)}
                onMouseLeave={() => setActiveDate(null)}
                onFocus={() => setActiveDate(day.date)}
                onBlur={() => setActiveDate(null)}
                className={cn(
                  "relative flex items-start justify-start rounded-[2px] p-1 text-[11px] leading-none tabular-nums transition-[filter] duration-150 ease-out hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  CELL_SIZE,
                  strong
                    ? "text-on-accent"
                    : day.totalPaise > 0
                      ? "text-text"
                      : "text-text-muted",
                )}
                style={{ backgroundColor: rampFill(day.totalPaise, max, "var(--area-orange)") }}
              >
                {Number(day.date.slice(8))}
                {day.date === today ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent"
                    aria-hidden="true"
                  />
                ) : null}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-text-muted">
        <span className="tabular-nums">
          {activeDays} {activeDays === 1 ? "day" : "days"} with spending · {formatINR(total)}
        </span>
        <span className="flex items-center gap-1.5" aria-hidden="true">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((step) => (
            <span
              key={step}
              className="h-[11px] w-[11px] rounded-[2px]"
              style={{
                backgroundColor:
                  step === 0 ? "var(--bg-muted)" : rampFill(step / 4, 1, "var(--area-orange)"),
              }}
            />
          ))}
          <span>More</span>
        </span>
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}
