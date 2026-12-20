import * as React from "react";
import { cn } from "@/lib/utils";

export function StatTile({
  label,
  value,
  delta,
  deltaTone = "muted",
  hint,
  sparkline,
  compact = false,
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
  /** Smaller, tighter presentation for inline stat rows. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col", compact ? "gap-0.5" : "gap-1", className)}>
      <span className={cn("font-medium text-text-muted", compact ? "text-[11.5px]" : "text-[12px]")}>{label}</span>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={cn("font-semibold leading-tight tracking-[-0.01em] tabular-nums text-text", compact ? "text-[18px]" : "text-[22px]")}>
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
      {hint ? <span className={cn("leading-snug text-text-muted", compact ? "text-[11.5px]" : "text-[12px]")}>{hint}</span> : null}
      {sparkline ? <div className="mt-2 h-8 w-full">{sparkline}</div> : null}
    </div>
  );
}
