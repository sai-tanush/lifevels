"use client";

import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { addDays, diffDays, formatDate, yearOf } from "@/lib/dates";
import { cn } from "@/lib/utils";

export type HeatmapDatum = { date: string; value: number };

const WEEKS = 53;
const ROWS = 7;
const CELL = 11;
const GAP = 3;
const STEP = CELL + GAP;
const LEFT = 28;
const TOP = 16;
const WIDTH = LEFT + WEEKS * STEP - GAP;
const HEIGHT = TOP + ROWS * STEP - GAP;

const WEEKDAY_LABELS: Record<number, string> = { 0: "Mon", 2: "Wed", 4: "Fri" };

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function rampFill(value: number, max: number, color: string): string {
  if (!(value > 0) || !(max > 0)) return "var(--bg-muted)";
  const ratio = value / max;
  if (ratio > 0.75) return color;
  const pct = ratio <= 0.25 ? 28 : ratio <= 0.5 ? 48 : 68;
  return `color-mix(in srgb, ${color} ${pct}%, var(--bg-muted))`;
}

function formatValue(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
}

type Cell = {
  key: string;
  week: number;
  day: number;
  date: string | null;
  value: number;
};

function buildCells(
  data: HeatmapDatum[],
  year: number,
): { cells: Cell[]; max: number; total: number; activeDays: number } {
  const byDate = new Map<string, number>();
  let total = 0;
  for (const entry of data) {
    if (!Number.isFinite(entry.value) || entry.value <= 0) continue;
    byDate.set(entry.date, (byDate.get(entry.date) ?? 0) + entry.value);
    total += entry.value;
  }
  const jan1 = `${year}-01-01`;
  const jan1Dow = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  const daysSinceMonday = (jan1Dow + 6) % 7;
  const gridStart = addDays(jan1, -daysSinceMonday);
  const cells: Cell[] = [];
  let max = 0;
  let activeDays = 0;

  for (let week = 0; week < WEEKS; week += 1) {
    for (let day = 0; day < ROWS; day += 1) {
      const date = addDays(gridStart, week * 7 + day);
      const inYear = yearOf(date) === year;
      const value = inYear ? (byDate.get(date) ?? 0) : 0;
      if (inYear && value > 0) {
        activeDays += 1;
        if (value > max) max = value;
      }
      cells.push({
        key: `${week}-${day}`,
        week,
        day,
        date: inYear ? date : null,
        value,
      });
    }
  }
  return { cells, max, total, activeDays };
}

type TooltipState = { x: number; y: number; date: string; value: number };

export type YearHeatmapProps = {
  data: HeatmapDatum[];
  year: number;
  color: string;
  unit: string;
  className?: string;
};

export function YearHeatmap({ data, year, color, unit, className }: YearHeatmapProps) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const initialScrollRef = React.useRef(false);
  const [edges, setEdges] = React.useState({ left: false, right: false });
  const [scrollable, setScrollable] = React.useState(false);
  const [tip, setTip] = React.useState<TooltipState | null>(null);

  const updateEdges = React.useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
    const canScroll = el.scrollWidth - el.clientWidth > 1;
    setScrollable((current) => (current === canScroll ? current : canScroll));
    setEdges((current) =>
      current.left === left && current.right === right ? current : { left, right },
    );
  }, []);

  React.useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const frame = window.requestAnimationFrame(() => {
      if (!initialScrollRef.current) {
        initialScrollRef.current = true;
        el.scrollLeft = el.scrollWidth;
      }
      updateEdges();
    });
    const observer = new ResizeObserver(() => {
      if (!initialScrollRef.current) {
        initialScrollRef.current = true;
        el.scrollLeft = el.scrollWidth;
      }
      updateEdges();
    });
    observer.observe(el);
    el.addEventListener("scroll", updateEdges, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("scroll", updateEdges);
    };
  }, [updateEdges]);
  const { cells, max, total, activeDays } = React.useMemo(
    () => buildCells(data, year),
    [data, year],
  );

  const gridStart = React.useMemo(() => {
    const jan1 = `${year}-01-01`;
    const daysSinceMonday = (new Date(Date.UTC(year, 0, 1)).getUTCDay() + 6) % 7;
    return addDays(jan1, -daysSinceMonday);
  }, [year]);

  const monthLabels = React.useMemo(() => {
    const formatter = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });
    return Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const first = `${year}-${pad2(month)}-01`;
      const week = Math.floor(diffDays(first, gridStart) / 7);
      return {
        month,
        week,
        label: formatter.format(new Date(Date.UTC(year, index, 1))).replace(".", ""),
      };
    });
  }, [gridStart, year]);

  function showTooltip(event: React.PointerEvent<SVGRectElement>, date: string, value: number) {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const wrapRect = wrap.getBoundingClientRect();
    const cellRect = event.currentTarget.getBoundingClientRect();
    const half = 52;
    const rawX = cellRect.left - wrapRect.left + CELL / 2;
    const x = Math.min(Math.max(rawX, half), Math.max(half, wrapRect.width - half));
    const y = Math.max(cellRect.top - wrapRect.top - 4, 0);
    setTip({ x, y, date, value });
  }

  const unitLabel = unit.trim();
  const monthlyTotals = monthLabels
    .map((month) => {
      const prefix = `${year}-${pad2(month.month)}`;
      const totalForMonth = data
        .filter((entry) => entry.date.startsWith(prefix) && entry.value > 0)
        .reduce((sum, entry) => sum + entry.value, 0);
      return { label: month.label, total: totalForMonth };
    })
    .filter((entry) => entry.total > 0);
  const srSummary =
    monthlyTotals.length > 0
      ? `Monthly totals: ${monthlyTotals
          .map(
            (entry) =>
              `${entry.label} ${formatValue(entry.total)}${unitLabel ? ` ${unitLabel}` : ""}`,
          )
          .join(", ")}.`
      : `No activity recorded in ${year}.`;

  return (
    <div ref={wrapRef} className={cn("relative w-full min-w-0", className)}>
      {scrollable ? (
        <div className="mb-1 flex h-6 items-center">
          {edges.left ? (
            <button
              type="button"
              onClick={() => {
                scrollerRef.current?.scrollTo({ left: 0, behavior: "smooth" });
              }}
              className="relative -ml-1 inline-flex h-6 items-center gap-0.5 rounded-md px-1 text-[11px] font-medium text-text-muted transition-colors duration-150 ease-out after:absolute after:-inset-x-2 after:-inset-y-2.5 after:content-[''] hover:text-text"
            >
              <ArrowLeft className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              Earlier
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="relative">
        <div
          ref={scrollerRef}
          tabIndex={0}
          role="group"
          aria-label={`${year} activity heatmap, scroll horizontally for earlier months`}
          className="overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          <svg
            width={WIDTH}
            height={HEIGHT}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="img"
            aria-label={`${year} activity heatmap: ${activeDays} active days, ${formatValue(total)} ${unitLabel} total`}
            className="block max-w-none select-none"
          >
            {Object.entries(WEEKDAY_LABELS).map(([row, label]) => (
              <text
                key={label}
                x={0}
                y={TOP + Number(row) * STEP + CELL - 1.5}
                fontSize={11}
                fill="var(--text-muted)"
                style={{ fontFamily: "var(--font-sans)" }}
              >
                {label}
              </text>
            ))}

            {monthLabels.map((month) => (
              <text
                key={month.month}
                x={LEFT + month.week * STEP}
                y={10}
                fontSize={11}
                fill="var(--text-muted)"
                style={{ fontFamily: "var(--font-sans)" }}
              >
                {month.label}
              </text>
            ))}

            {cells.map((cell) => {
              const x = LEFT + cell.week * STEP;
              const y = TOP + cell.day * STEP;
              if (!cell.date) {
                return (
                  <rect
                    key={cell.key}
                    x={x}
                    y={y}
                    width={CELL}
                    height={CELL}
                    rx={2}
                    fill="transparent"
                  />
                );
              }
              const label = `${formatDate(cell.date)}: ${cell.value > 0 ? `${formatValue(cell.value)}${unitLabel ? ` ${unitLabel}` : ""}` : "no entry"}`;
              return (
                <rect
                  key={cell.key}
                  x={x}
                  y={y}
                  width={CELL}
                  height={CELL}
                  rx={2}
                  fill={rampFill(cell.value, max, color)}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") showTooltip(event, cell.date!, cell.value);
                  }}
                  onPointerDown={(event) => showTooltip(event, cell.date!, cell.value)}
                  onPointerLeave={(event) => {
                    if (event.pointerType === "mouse") setTip(null);
                  }}
                  className="cursor-default"
                >
                  <title>{label}</title>
                </rect>
              );
            })}
          </svg>
        </div>
        {edges.left ? (
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-bg via-bg/70 to-transparent"
            aria-hidden="true"
          />
        ) : null}
        {edges.right ? (
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-bg to-transparent"
            aria-hidden="true"
          />
        ) : null}
      </div>

      {tip ? (
        <div
          role="status"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-border bg-popover px-3 py-2 text-[12px] leading-snug text-popover-foreground shadow-[var(--shadow-popover)] tabular-nums"
          style={{ left: tip.x, top: tip.y }}
        >
          <span className="text-text-muted">{formatDate(tip.date)}</span>
          <span className="mx-1.5 text-text-muted">·</span>
          <span className="font-medium">
            {tip.value > 0
              ? `${formatValue(tip.value)}${unitLabel ? ` ${unitLabel}` : ""}`
              : "No entry"}
          </span>
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-text-muted">
        <span className="tabular-nums">
          {activeDays} active {activeDays === 1 ? "day" : "days"} · {formatValue(total)}
          {unitLabel ? ` ${unitLabel}` : ""} in {year}
        </span>
        <span className="flex items-center gap-1.5" aria-hidden="true">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((step) => (
            <span
              key={step}
              className="h-[11px] w-[11px] rounded-[2px]"
              style={{
                backgroundColor: step === 0 ? "var(--bg-muted)" : rampFill(step / 4, 1, color),
              }}
            />
          ))}
          <span>More</span>
        </span>
      </div>
      <p className="sr-only">{srSummary}</p>
    </div>
  );
}
