import { CategoryIcon } from "@/components/finance/category-icon";
import { categoryVisual } from "@/components/finance/category-visuals";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { formatPercent } from "@/lib/format";
import { formatINR } from "@/lib/money";
import type { CategoryBreakdownRow } from "@/server/services/finance";

export function SpendingCategoryBreakdown({
  rows,
  totalPaise,
}: {
  rows: CategoryBreakdownRow[];
  totalPaise: number;
}) {
  const safeTotal = Math.max(totalPaise, 1);
  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const visual = categoryVisual({ name: row.name, icon: row.icon, color: row.color });
        return (
          <li key={row.categoryId ?? row.name}>
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 text-[14px] text-text">
                <CategoryIcon name={row.name} icon={row.icon} color={row.color} size="sm" />
                <span className="truncate">{row.name}</span>
              </span>
              <span className="flex shrink-0 items-baseline gap-2 text-[12px] tabular-nums">
                <span className="text-text">{formatINR(row.total)}</span>
                <span className="w-9 text-right text-text-muted">
                  {formatPercent((row.total / safeTotal) * 100)}
                </span>
              </span>
            </div>
            <ProgressBar
              className="mt-1.5"
              value={row.total}
              max={safeTotal}
              hideLabel
              label={`${row.name} share of spending`}
              size="thin"
              color={visual.colorVar}
            />
          </li>
        );
      })}
    </ul>
  );
}
