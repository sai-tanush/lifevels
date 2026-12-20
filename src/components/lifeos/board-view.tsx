import * as React from "react";
import { cn } from "@/lib/utils";

export type BoardColumn<T> = {
  key: string;
  label: string;
  items: T[];
  emptyLabel?: string;
  renderItem: (item: T) => React.ReactNode;
  getItemKey: (item: T) => string;
};

/**
 * Generic multi-column board used by task-style views. Calm Notion board:
 * column title + count above a thin divider, hover rows, no card chrome.
 */
export function BoardView<T>({
  columns,
  ariaLabel,
  className,
  itemClassName,
  gridClassName = "grid gap-8 md:grid-cols-3 md:gap-6",
}: {
  columns: BoardColumn<T>[];
  ariaLabel?: string;
  className?: string;
  itemClassName?: string;
  gridClassName?: string;
}) {
  return (
    <div className={cn(gridClassName, className)} role="region" aria-label={ariaLabel}>
      {columns.map((column) => (
        <section key={column.key} aria-label={column.label} className="min-w-0">
          <div className="mb-1 flex items-baseline justify-between gap-2 border-b border-border pb-2">
            <h2 className="text-[13px] font-medium text-text">{column.label}</h2>
            <span className="text-[12px] tabular-nums text-text-muted">{column.items.length}</span>
          </div>
          {column.items.length === 0 ? (
            <p className="py-3 text-[12.5px] text-text-muted">
              {column.emptyLabel ?? "Nothing here."}
            </p>
          ) : (
            <ul>
              {column.items.map((item) => (
                <li
                  key={column.getItemKey(item)}
                  className={cn(
                    "rounded-md transition-colors duration-150 ease-out hover:bg-bg-subtle",
                    itemClassName,
                  )}
                >
                  {column.renderItem(item)}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
