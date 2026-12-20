import * as React from "react";
import { addDays, formatDate, startOfISOWeek } from "@/lib/dates";
import { cn } from "@/lib/utils";

export type MiniHeatmapDatum = { date: string; value: number };

const WEEKS = 12;
const CELL = 10;
const GAP = 2;
const STEP = CELL + GAP;
const WIDTH = WEEKS * STEP - GAP;
const HEIGHT = 7 * STEP - GAP;

function fillFor(value: number, max: number, color: string): string {
  if (!(value > 0) || !(max > 0)) return "var(--bg-muted)";
  const ratio = value / max;
  if (ratio > 0.75) return color;
  const pct = ratio <= 0.25 ? 28 : ratio <= 0.5 ? 48 : 68;
  return `color-mix(in srgb, ${color} ${pct}%, var(--bg-muted))`;
}

export function MiniHeatmap({
  data,
  today,
  color,
  className,
}: {
  data: MiniHeatmapDatum[];
  today: string;
  color: string;
  className?: string;
}) {
  const start = addDays(startOfISOWeek(today), -(WEEKS - 1) * 7);
  const map = new Map<string, number>();
  let max = 0;
  for (const entry of data) {
    if (!(entry.value > 0)) continue;
    map.set(entry.date, entry.value);
    if (entry.value > max) max = entry.value;
  }

  const cells: React.ReactNode[] = [];
  let activeDays = 0;
  for (let week = 0; week < WEEKS; week += 1) {
    for (let day = 0; day < 7; day += 1) {
      const date = addDays(start, week * 7 + day);
      if (date > today) {
        cells.push(
          <rect
            key={`${week}-${day}`}
            x={week * STEP}
            y={day * STEP}
            width={CELL}
            height={CELL}
            rx={2}
            fill="transparent"
          />,
        );
        continue;
      }
      const value = map.get(date) ?? 0;
      if (value > 0) activeDays += 1;
      cells.push(
        <rect
          key={`${week}-${day}`}
          x={week * STEP}
          y={day * STEP}
          width={CELL}
          height={CELL}
          rx={2}
          fill={fillFor(value, max, color)}
        >
          <title>{`${formatDate(date)}: ${value > 0 ? value : "no entry"}`}</title>
        </rect>,
      );
    }
  }

  return (
    <svg
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Last ${WEEKS} weeks: ${activeDays} active days`}
      className={cn("block shrink-0", className)}
    >
      {cells}
    </svg>
  );
}
