import * as React from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Title + one-line takeaway above each chart. No border, no box. */
export function ChartFrame({
  title,
  takeaway,
  children,
  className,
  action,
}: {
  title: string;
  takeaway?: ReactNode;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold leading-snug text-text">{title}</h3>
          {takeaway ? (
            <p className="mt-0.5 text-[12px] leading-snug text-text-muted">{takeaway}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0 text-[12px]">{action}</div> : null}
      </div>
      {children}
    </div>
  );
}

/** Empty data state for a single chart: one muted line and an optional action. */
export function ChartEmpty({
  message,
  action,
  minHeight = 96,
  className,
}: {
  message: string;
  action?: ReactNode;
  minHeight?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start justify-center gap-2 text-[13px] text-text-muted",
        className,
      )}
      style={{ minHeight }}
    >
      <span>{message}</span>
      {action ? <div className="flex items-center">{action}</div> : null}
    </div>
  );
}

export function ChartLegend({
  items,
  className,
}: {
  items: { label: string; color: string }[];
  className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div
      className={cn(
        "mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-text-muted",
        className,
      )}
    >
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}
