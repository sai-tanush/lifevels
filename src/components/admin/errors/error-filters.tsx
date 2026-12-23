import Link from "next/link";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { ERROR_SOURCES, ERROR_SOURCE_LABELS } from "@/server/admin/errors/record";
import type { AppErrorStatus } from "@/server/system/schema";
import type { ErrorRange } from "@/server/admin/errors/queries";

const STATUS_OPTIONS: Array<{ value: AppErrorStatus | "all"; label: string }> = [
  { value: "all", label: "Any status" },
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "ignored", label: "Ignored" },
];

const RANGE_OPTIONS: Array<{ value: ErrorRange; label: string }> = [
  { value: "all", label: "Any time" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

export function ErrorFilters({
  status,
  source,
  range,
}: {
  status: AppErrorStatus | "all";
  source: (typeof ERROR_SOURCES)[number] | "all";
  range: ErrorRange;
}) {
  const hasFilters = status !== "all" || source !== "all" || range !== "all";
  return (
    <form
      method="get"
      action="/admin/errors"
      className="grid gap-3 @min-[680px]:grid-cols-[160px_180px_170px_auto] @min-[680px]:items-end"
      data-testid="admin-error-filters"
    >
      <div className="min-w-0 space-y-1">
        <label htmlFor="errors-status" className="block text-[12px] font-medium text-text-muted">
          Status
        </label>
        <NativeSelect id="errors-status" name="status" defaultValue={status}>
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="min-w-0 space-y-1">
        <label htmlFor="errors-source" className="block text-[12px] font-medium text-text-muted">
          Source
        </label>
        <NativeSelect id="errors-source" name="source" defaultValue={source}>
          <option value="all">Any source</option>
          {ERROR_SOURCES.map((value) => (
            <option key={value} value={value}>
              {ERROR_SOURCE_LABELS[value]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="min-w-0 space-y-1">
        <label htmlFor="errors-range" className="block text-[12px] font-medium text-text-muted">
          Last seen
        </label>
        <NativeSelect id="errors-range" name="range" defaultValue={range}>
          {RANGE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex items-center gap-2">
        <Button type="submit" variant="outline" size="sm">
          Filter
        </Button>
        {hasFilters ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/errors">Clear</Link>
          </Button>
        ) : null}
      </div>
    </form>
  );
}
