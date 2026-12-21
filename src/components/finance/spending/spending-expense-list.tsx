import { CategoryIcon } from "@/components/finance/category-icon";
import { formatDayMonth } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import type { SpendingTransaction } from "@/server/services/spending";

export function SpendingExpenseList({
  rows,
  showDate = false,
}: {
  rows: SpendingTransaction[];
  showDate?: boolean;
}) {
  return (
    <ul className="divide-y divide-border/70 border-t border-border">
      {rows.map((tx) => {
        const title = tx.note || tx.categoryName || "Expense";
        const metaParts = [tx.categoryName, tx.accountName, showDate ? formatDayMonth(tx.date) : null].filter(
          (part): part is string => Boolean(part),
        );
        return (
          <li key={tx.id} className="flex items-center gap-3 px-1 py-2.5">
            <CategoryIcon
              name={tx.categoryName}
              icon={tx.categoryIcon}
              color={tx.categoryColor}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] text-text">{title}</p>
              <p className="truncate text-[12px] text-text-muted">
                {metaParts.length > 0 ? metaParts.join(" · ") : "Uncategorized"}
              </p>
            </div>
            <span className="shrink-0 text-[13px] font-medium tabular-nums text-text">
              −{formatINR(tx.amountPaise)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
