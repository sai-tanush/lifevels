import Link from "next/link";
import { ArrowRight, CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AnalyticsTab } from "@/server/services/analytics";
import type { AnalyticsRange } from "@/server/services/analytics";

export const TAB_LINKS: { key: AnalyticsTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "goals", label: "Goals" },
  { key: "habits", label: "Habits & hobbies" },
  { key: "body", label: "Body" },
  { key: "learning", label: "Learning" },
  { key: "finance", label: "Finance" },
  { key: "gym", label: "Gym" },
  { key: "mood", label: "Mood" },
];

const RANGE_OPTIONS: { key: "week" | "month" | "quarter" | "year"; label: string }[] = [
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "quarter", label: "Quarter" },
  { key: "year", label: "Year" },
];

export type QueryState = {
  range: AnalyticsRange;
  tab: AnalyticsTab;
};

export function analyticsHref(
  state: QueryState,
  overrides: { tab?: AnalyticsTab; rangeKey?: string; from?: string; to?: string; compare?: boolean },
): string {
  const params = new URLSearchParams();
  const rangeKey = overrides.rangeKey ?? state.range.key;
  const tab = overrides.tab ?? state.tab;
  const compare = overrides.compare ?? state.range.compare;
  params.set("range", rangeKey);
  if (rangeKey === "custom") {
    params.set("from", overrides.from ?? state.range.start);
    params.set("to", overrides.to ?? state.range.end);
  }
  if (tab !== "overview") params.set("tab", tab);
  if (!compare) params.set("compare", "0");
  return `/analytics?${params.toString()}`;
}

export function AnalyticsControls({ range, tab }: QueryState) {
  return (
    <div className="mb-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div
          role="group"
          aria-label="Date range"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-bg-subtle p-1"
        >
          {RANGE_OPTIONS.map((option) => {
            const active = range.key === option.key;
            return (
              <Link
                key={option.key}
                href={analyticsHref({ range, tab }, { rangeKey: option.key })}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "inline-flex h-9 items-center rounded-md px-3 text-[13px] font-medium transition-colors duration-150 ease-out md:h-8",
                  active ? "bg-bg text-text shadow-sm" : "text-text-muted hover:text-text",
                )}
              >
                {option.label}
              </Link>
            );
          })}
          <Link
            href={analyticsHref({ range, tab }, { rangeKey: "custom", from: range.start, to: range.end })}
            aria-current={range.key === "custom" ? "true" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors duration-150 ease-out md:h-8",
              range.key === "custom"
                ? "bg-bg text-text shadow-sm"
                : "text-text-muted hover:text-text",
            )}
          >
            <CalendarRange className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Custom
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-text-muted">
          <span>
            Comparing to{" "}
            <span className="text-text">{range.compare ? range.previousLabel : "nothing"}</span>
          </span>
          <Link
            href={analyticsHref({ range, tab }, { compare: !range.compare })}
            className="font-medium text-text-muted underline-offset-4 transition-colors duration-150 ease-out hover:text-text hover:underline"
          >
            {range.compare ? "Turn off" : "Turn on"}
          </Link>
        </div>
      </div>

      {range.key === "custom" ? (
        <form
          method="get"
          action="/analytics"
          className="flex flex-wrap items-end gap-x-4 gap-y-3"
        >
          <input type="hidden" name="range" value="custom" />
          {tab !== "overview" ? <input type="hidden" name="tab" value={tab} /> : null}
          {!range.compare ? <input type="hidden" name="compare" value="0" /> : null}
          <label className="flex flex-col gap-1 text-[12px] font-medium text-text-muted">
            From
            <input
              type="date"
              name="from"
              defaultValue={range.start}
              max={range.today}
              className="h-11 rounded-md border border-border bg-bg px-3 text-[13px] text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-text-muted">
            To
            <input
              type="date"
              name="to"
              defaultValue={range.end}
              max={range.today}
              className="h-11 rounded-md border border-border bg-bg px-3 text-[13px] text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9"
            />
          </label>
          <Button type="submit" variant="outline" size="sm" className="h-11 md:h-9">
            Apply range
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </form>
      ) : null}

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[12px] text-text-muted">
        <p className="tabular-nums">
          Showing <span className="text-text">{range.label}</span> · {range.start} to {range.end}
        </p>
        <p className="tabular-nums">
          {range.elapsedPct}% of period elapsed
          {range.days > 1 ? ` · ${range.days} days` : ""}
        </p>
      </div>

      <nav
        aria-label="Analytics sections"
        className="-mx-1 flex gap-x-4 overflow-x-auto border-b border-border px-1 pb-0"
      >
        {TAB_LINKS.map((link) => {
          const active = link.key === tab;
          return (
            <Link
              key={link.key}
              href={analyticsHref({ range, tab }, { tab: link.key })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-0.5 text-[13px] font-medium transition-colors duration-150 ease-out md:min-h-9",
                active
                  ? "border-text text-text"
                  : "border-transparent text-text-muted hover:text-text",
              )}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
