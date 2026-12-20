import * as React from "react";
import { cn } from "@/lib/utils";

export function StatTile({
  label,
  value,
  delta,
  deltaTone = "muted",
  hint,
  sparkline,
  className,
}: {
  label: string;
  value: React.ReactNode;
  /** Change vs. previous period, e.g. "+12% vs last month". */
  delta?: React.ReactNode;
  deltaTone?: "positive" | "negative" | "muted";
  /** Supporting line or target. */
  hint?: React.ReactNode;
  /** Optional sparkline node. */
  sparkline?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-[12px] font-medium text-text-muted">{label}</span>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[22px] font-semibold leading-tight tracking-[-0.01em] tabular-nums text-text">
          {value}
        </span>
        {delta ? (
          <span
            className={cn(
              "text-[12px] tabular-nums",
              deltaTone === "positive" && "text-success",
              deltaTone === "negative" && "text-danger",
              deltaTone === "muted" && "text-text-muted",
            )}
          >
            {delta}
          </span>
        ) : null}
      </div>
      {hint ? <span className="text-[12px] text-text-muted">{hint}</span> : null}
      {sparkline ? <div className="mt-2 h-8 w-full">{sparkline}</div> : null}
    </div>
  );
}
