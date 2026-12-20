"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AnalyticsTab } from "@/server/services/analytics";
import { analyticsHref, type QueryState } from "./query";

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

const SCROLL_ROW =
  "overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden";

export function AnalyticsControls({
  range,
  tab,
  onTabSelect,
  onTabPrefetch,
}: QueryState & {
  onTabSelect?: (tab: AnalyticsTab) => void;
  onTabPrefetch?: (tab: AnalyticsTab) => void;
}) {
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const tabsRef = React.useRef<HTMLElement>(null);
  const activeTabRef = React.useRef<HTMLAnchorElement>(null);
  const [edges, setEdges] = React.useState({ left: false, right: false });

  const updateEdges = React.useCallback(() => {
    const el = tabsRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 1;
    const right = max > 1 && el.scrollLeft < max - 1;
    setEdges((current) =>
      current.left === left && current.right === right ? current : { left, right },
    );
  }, []);

  React.useEffect(() => {
    const nav = tabsRef.current;
    const el = activeTabRef.current;
    if (!nav || !el) return;
    const target = el.offsetLeft - (nav.clientWidth - el.clientWidth) / 2;
    nav.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  }, [tab]);

  React.useEffect(() => {
    const nav = tabsRef.current;
    if (!nav) return;
    updateEdges();
    const frame = window.requestAnimationFrame(updateEdges);
    nav.addEventListener("scroll", updateEdges, { passive: true });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(nav);
    return () => {
      window.cancelAnimationFrame(frame);
      nav.removeEventListener("scroll", updateEdges);
      observer.disconnect();
    };
  }, [updateEdges]);

  const maskImage =
    edges.left && edges.right
      ? "linear-gradient(to right, transparent 0, black 16px, black calc(100% - 16px), transparent 100%)"
      : edges.right
        ? "linear-gradient(to right, black calc(100% - 24px), transparent 100%)"
        : edges.left
          ? "linear-gradient(to right, transparent 0, black 24px)"
          : undefined;

  const customActive = range.key === "custom";
  const compareTarget =
    range.key === "year"
      ? range.previous.start.slice(0, 4)
      : range.previousShort.replace(/^last /, "").replace(/^prev /, "previous ");
  const elapsed = Math.round(range.elapsedPct);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-text-muted md:mb-4">
        <span className="tabular-nums text-text">{range.label}</span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-2">
          <Link
            href={analyticsHref({ range, tab }, { compare: !range.compare })}
            prefetch={false}
            role="switch"
            aria-checked={range.compare}
            aria-label="Compare to previous period"
            className={cn(
              "group relative inline-flex h-5 w-8 shrink-0 items-center rounded-full transition-colors duration-150 ease-out after:absolute after:-inset-2.5",
              range.compare ? "bg-accent" : "bg-border",
            )}
          >
            <span
              className={cn(
                "block h-3.5 w-3.5 rounded-full bg-bg shadow-sm transition-transform duration-150 ease-out",
                range.compare ? "translate-x-[17px]" : "translate-x-[3px]",
              )}
              aria-hidden="true"
            />
          </Link>
          <span className="tabular-nums">
            {range.compare ? `vs ${compareTarget}` : "comparison off"}
          </span>
        </span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">{elapsed}% elapsed</span>
      </div>

      <div className="-mx-4 mb-6 border-b border-border bg-bg/85 px-4 backdrop-blur-xl supports-[backdrop-filter]:bg-bg/75 sticky top-0 z-20 md:top-12 md:mx-0 md:mb-8 md:px-0">
        <div className="flex flex-col gap-2 py-2 md:flex-row md:items-center md:justify-between md:gap-4">
          <div
            role="group"
            aria-label="Date range"
            className="grid w-full grid-cols-5 items-center gap-1 rounded-lg bg-bg-subtle p-1 md:inline-flex md:w-auto md:flex-nowrap"
          >
            {RANGE_OPTIONS.map((option) => {
              const active = range.key === option.key;
              return (
                <Link
                  key={option.key}
                  href={analyticsHref({ range, tab }, { rangeKey: option.key })}
                  prefetch={false}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "inline-flex h-9 w-full items-center justify-center rounded-md px-1 text-[12px] font-medium transition-colors duration-150 ease-out md:h-8 md:w-auto md:px-3 md:text-[13px]",
                    active ? "bg-bg text-text shadow-sm" : "text-text-muted hover:text-text",
                  )}
                >
                  {option.label}
                </Link>
              );
            })}
            <Link
              href={analyticsHref(
                { range, tab },
                { rangeKey: "custom", from: range.start, to: range.end },
              )}
              prefetch={false}
              aria-current={customActive ? "true" : undefined}
              className={cn(
                "hidden h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors duration-150 ease-out md:inline-flex",
                customActive ? "bg-bg text-text shadow-sm" : "text-text-muted hover:text-text",
              )}
            >
              <CalendarRange className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Custom
            </Link>

            <Dialog.Root open={sheetOpen} onOpenChange={setSheetOpen}>
              <Dialog.Trigger asChild>
                <button
                  type="button"
                  aria-current={customActive ? "true" : undefined}
                  className={cn(
                    "inline-flex h-9 w-full items-center justify-center gap-1 rounded-md px-1 text-[12px] font-medium transition-colors duration-150 ease-out md:hidden",
                    customActive ? "bg-bg text-text shadow-sm" : "text-text-muted hover:text-text",
                  )}
                >
                  <CalendarRange className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Custom
                </button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
                <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-xl border-t border-border bg-bg p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-popover)] focus:outline-none">
                  <div
                    className="mx-auto mb-4 h-1 w-10 rounded-full bg-border"
                    aria-hidden="true"
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Dialog.Title className="text-[15px] font-semibold text-text">
                        Custom range
                      </Dialog.Title>
                      <Dialog.Description className="mt-0.5 text-[12px] text-text-muted">
                        Pick a start and end date.
                      </Dialog.Description>
                    </div>
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        className="inline-flex h-9 items-center rounded-md px-2 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
                      >
                        Cancel
                      </button>
                    </Dialog.Close>
                  </div>
                  <form
                    method="get"
                    action="/analytics"
                    className="mt-4 space-y-4"
                    onSubmit={() => setSheetOpen(false)}
                  >
                    <input type="hidden" name="range" value="custom" />
                    {tab !== "overview" ? <input type="hidden" name="tab" value={tab} /> : null}
                    {!range.compare ? <input type="hidden" name="compare" value="0" /> : null}
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1 text-[12px] font-medium text-text-muted">
                        From
                        <input
                          type="date"
                          name="from"
                          defaultValue={range.start}
                          max={range.today}
                          className="h-11 rounded-md border border-border bg-bg px-3 text-[13px] text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[12px] font-medium text-text-muted">
                        To
                        <input
                          type="date"
                          name="to"
                          defaultValue={range.end}
                          max={range.today}
                          className="h-11 rounded-md border border-border bg-bg px-3 text-[13px] text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        />
                      </label>
                    </div>
                    <Button type="submit" className="w-full">
                      Apply range
                    </Button>
                  </form>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        </div>

        <nav
          ref={tabsRef}
          aria-label="Analytics sections"
          style={{ maskImage, WebkitMaskImage: maskImage }}
          className={cn(
            "-mx-4 flex flex-nowrap items-center gap-x-4 px-4 md:mx-0 md:px-0",
            SCROLL_ROW,
          )}
        >
          {TAB_LINKS.map((link) => {
            const active = link.key === tab;
            return (
              <Link
                key={link.key}
                ref={active ? activeTabRef : undefined}
                href={analyticsHref({ range, tab }, { tab: link.key })}
                prefetch={false}
                onClick={(event) => {
                  if (!onTabSelect) return;
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  ) {
                    return;
                  }
                  event.preventDefault();
                  onTabSelect(link.key);
                }}
                onMouseEnter={() => onTabPrefetch?.(link.key)}
                onFocus={() => onTabPrefetch?.(link.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-0.5 text-[13px] font-medium transition-colors duration-150 ease-out md:min-h-9",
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

      {customActive ? (
        <form
          method="get"
          action="/analytics"
          className="mb-6 hidden flex-wrap items-end gap-x-4 gap-y-3 md:flex"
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
    </>
  );
}
