import * as React from "react";
import { cn } from "@/lib/utils";

export function ProgressBar({
  value,
  max = 100,
  label,
  valueLabel,
  color,
  hideLabel = false,
  className,
}: {
  value: number;
  max?: number;
  /** Muted label shown on the left above the bar. */
  label?: React.ReactNode;
  /** Text shown on the right above the bar; defaults to "value / max". */
  valueLabel?: React.ReactNode;
  /** Any CSS color, e.g. `var(--area-green)`. Defaults to the brand accent. */
  color?: string;
  hideLabel?: boolean;
  className?: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const pct = (clamped / safeMax) * 100;

  return (
    <div className={cn("w-full", className)}>
      {!hideLabel && (label || valueLabel) ? (
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
          <span className="min-w-0 truncate">{label}</span>
          <span className="shrink-0 tabular-nums">
            {valueLabel ?? `${formatNum(value)} / ${formatNum(max)}`}
          </span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-label={typeof label === "string" ? label : undefined}
        className="h-1.5 w-full overflow-hidden rounded-[2px] bg-bg-muted"
      >
        <div
          className="h-full rounded-[2px] transition-[width] duration-150 ease-out"
          style={{
            width: `${Math.max(0, Math.min(100, pct))}%`,
            backgroundColor: color ?? "var(--accent)",
          }}
        />
      </div>
    </div>
  );
}

function formatNum(n: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);
}
