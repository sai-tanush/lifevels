import { resolveIcon } from "@/lib/icons";
import { formatINR } from "@/lib/money";
import type { BudgetVsActualRow } from "@/server/services/finance";

export function BudgetBulletList({ rows }: { rows: BudgetVsActualRow[] }) {
  return (
    <ul className="space-y-5">
      {rows.map((row) => {
        const Icon = resolveIcon(row.icon);
        const max = Math.max(row.limitPaise, row.spentPaise, 1);
        const spentPct = Math.min(100, (row.spentPaise / max) * 100);
        const limitPct = Math.min(100, (row.limitPaise / max) * 100);
        const color =
          row.status === "over"
            ? "var(--danger)"
            : row.status === "warning"
              ? "var(--warning)"
              : "var(--accent)";
        return (
          <li key={row.budgetId} className="min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-text">
                <Icon
                  className="h-4 w-4 shrink-0 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="truncate">{row.name}</span>
              </span>
              <span className="flex shrink-0 items-baseline gap-2 text-[12px] tabular-nums">
                <span className="text-text">
                  {formatINR(row.spentPaise)} / {formatINR(row.limitPaise)}
                </span>
                <span
                  className={
                    row.status === "over"
                      ? "text-danger"
                      : row.status === "warning"
                        ? "text-warning"
                        : "text-text-muted"
                  }
                >
                  {Math.round(row.pct)}%
                </span>
              </span>
            </div>
            <div
              className="relative mt-2 h-2 w-full rounded-[2px] bg-bg-muted"
              role="img"
              aria-label={`${row.name}: ${Math.round(row.pct)}% of budget`}
            >
              <div
                className="h-full rounded-[2px]"
                style={{ width: `${spentPct}%`, backgroundColor: color }}
              />
              <span
                className="absolute -bottom-0.5 -top-0.5 w-px -translate-x-1/2 bg-text/50"
                style={{ left: `${limitPct}%` }}
                aria-hidden="true"
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
