import * as React from "react";
import { cn } from "@/lib/utils";

export type DataTableColumn<T> = {
  key: string;
  header: React.ReactNode;
  render: (row: T) => React.ReactNode;
  align?: "left" | "right";
  /** Secondary columns collapse on small screens to avoid horizontal scroll. */
  secondary?: boolean;
  className?: string;
};

/**
 * Generic Life OS table: hover row, thin dividers, tabular numbers.
 * Secondary columns hide below `sm` so tables stay usable at 360px.
 */
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  emptyLabel = "Nothing here yet.",
  className,
  ariaLabel,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  emptyLabel?: string;
  className?: string;
  ariaLabel?: string;
}) {
  if (rows.length === 0) {
    return <p className={cn("py-2 text-[13px] text-text-muted", className)}>{emptyLabel}</p>;
  }
  return (
    <div
      className={cn("min-w-0 overflow-x-auto", className)}
      tabIndex={0}
      role="region"
      aria-label={ariaLabel ?? "Table (scrollable)"}
    >
      <table className="w-full min-w-0 border-collapse text-[13px]" aria-label={ariaLabel}>
        <thead>
          <tr className="border-b border-border">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap px-2 pb-2 text-[11px] font-medium uppercase tracking-[0.04em] text-text-muted first:pl-0 last:pr-0",
                  column.align === "right" ? "text-right" : "text-left",
                  column.secondary && "hidden sm:table-cell",
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={getRowKey(row)}
              className="border-b border-border transition-colors duration-150 ease-out last:border-b-0 hover:bg-bg-subtle"
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    "px-2 py-2.5 align-middle text-text first:pl-0 last:pr-0",
                    column.align === "right" && "text-right tabular-nums",
                    column.secondary && "hidden sm:table-cell",
                    column.className,
                  )}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
