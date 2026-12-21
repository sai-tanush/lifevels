"use client";

import * as React from "react";
import Link from "next/link";
import { formatINR } from "@/lib/money";
import { summarizePoints } from "@/components/charts/chart-primitives";
import { cn } from "@/lib/utils";

export type SpendingBarDatum = {
  date: string;
  label: string;
  fullLabel: string;
  value: number;
  href: string;
  highlight?: boolean;
};

export function SpendingBarChart({
  data,
  ariaLabel,
  color = "var(--area-orange)",
}: {
  data: SpendingBarDatum[];
  ariaLabel: string;
  color?: string;
}) {
  const [active, setActive] = React.useState<number | null>(null);
  if (data.length === 0) return null;

  const max = Math.max(1, ...data.map((datum) => datum.value));
  const summary = summarizePoints(
    data.map((datum) => ({ label: datum.fullLabel, value: datum.value })),
    "inr",
  );
  const activeDatum = active !== null ? data[active] : null;
  const leftPct = active !== null ? ((active + 0.5) / data.length) * 100 : 50;

  return (
    <div className="relative min-w-0">
      {activeDatum ? (
        <div
          role="status"
          className="pointer-events-none absolute bottom-full z-10 mb-1 w-max max-w-[150px] -translate-x-1/2 rounded-lg border border-border bg-popover px-3 py-2 text-[12px] leading-snug text-popover-foreground shadow-[var(--shadow-popover)] tabular-nums"
          style={{ left: `clamp(64px, ${leftPct}%, calc(100% - 64px))` }}
        >
          <p className="font-medium text-text">{activeDatum.fullLabel}</p>
          <p className="text-text-muted">{formatINR(activeDatum.value)}</p>
        </div>
      ) : null}
      <div role="group" aria-label={ariaLabel} className="relative min-w-0">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[132px]">
          {[0, 50, 100].map((top) => (
            <div
              key={top}
              className="absolute inset-x-0 border-t border-dashed"
              style={{ top: `${top}%`, borderColor: "var(--chart-grid)" }}
            />
          ))}
        </div>
        <div className="relative flex items-end gap-[3px] md:gap-1.5">
          {data.map((datum, index) => {
            const heightPct = datum.value > 0 ? Math.max((datum.value / max) * 100, 2) : 0;
            const isActive = active === index;
            return (
              <Link
                key={datum.date}
                href={datum.href}
                scroll={false}
                aria-label={`${datum.fullLabel}: ${formatINR(datum.value)}`}
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="group flex min-w-0 flex-1 flex-col rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="flex h-[132px] w-full items-end justify-center">
                  <span
                    className="w-full max-w-[28px] rounded-t-[2px] transition-[height,opacity] duration-150 ease-out md:max-w-[36px]"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: color,
                      opacity: datum.highlight || isActive ? 1 : 0.78,
                    }}
                  />
                </span>
                <span
                  className={cn(
                    "mt-1 flex h-4 items-center justify-center gap-1 text-[11px] leading-4 tabular-nums",
                    datum.highlight ? "font-medium text-text" : "text-text-muted",
                  )}
                >
                  {datum.highlight ? (
                    <span className="h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                  ) : null}
                  <span className="truncate">{datum.label}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}
