"use client";

import * as React from "react";

const AREA_TONES = [
  "bg-area-blue",
  "bg-area-green",
  "bg-area-orange",
  "bg-area-purple",
  "bg-area-yellow",
  "bg-area-pink",
] as const;

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const FIRST_DAY_OFFSET = 4;
const DAY_COUNT = 365;

function toneFor(dayIndex: number): string {
  let hash = Math.imul(dayIndex + 1, 2654435761) >>> 0;
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822519) >>> 0;
  hash ^= hash >>> 13;
  if (hash % 100 < 14) return "bg-bg-muted";
  return AREA_TONES[(hash >>> 8) % AREA_TONES.length];
}

export const YEAR_GRID_DAYS = Array.from({ length: DAY_COUNT }, (_, dayIndex) => {
  const slot = dayIndex + FIRST_DAY_OFFSET;
  return {
    dayIndex,
    col: Math.floor(slot / 7),
    row: slot % 7,
    tone: toneFor(dayIndex),
  };
});

const MONTHS = (() => {
  let cursor = 0;
  return MONTH_LENGTHS.map((length, index) => {
    const col = Math.floor((cursor + FIRST_DAY_OFFSET) / 7);
    cursor += length;
    return { name: MONTH_NAMES[index], col };
  });
})();

export function YearSheet() {
  const [hot, setHot] = React.useState<number | null>(null);

  function handlePointerOver(event: React.PointerEvent<HTMLDivElement>) {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-day]");
    if (!target) return;
    const day = Number(target.dataset.day);
    setHot(Number.isNaN(day) ? null : day);
  }

  return (
    <div
      aria-hidden="true"
      className="min-w-0 select-none"
      onPointerOver={handlePointerOver}
      onPointerLeave={() => setHot(null)}
    >
      <div className="hidden grid-cols-[repeat(53,minmax(0,1fr))] sm:grid">
        {MONTHS.map((month) => (
          <span
            key={month.name}
            style={{ gridColumnStart: month.col + 1 }}
            className="whitespace-nowrap pb-2 text-[12px] leading-none text-text-muted"
          >
            {month.name}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-[repeat(53,minmax(0,1fr))] gap-[2px] sm:gap-[3px]">
        {YEAR_GRID_DAYS.map((day) => {
          const lifted = hot === day.dayIndex;
          const style = {
            "--col": day.col,
            "--row": day.row,
            transform: lifted ? "translateY(-3px) scale(1.25)" : undefined,
          } as React.CSSProperties;
          return (
            <span
              key={day.dayIndex}
              data-day={day.dayIndex}
              style={style}
              className={`year-cell block aspect-square w-full rounded-[2px] ${day.tone} ${
                day.dayIndex === 0
                  ? "z-10 ring-2 ring-accent ring-offset-1 ring-offset-bg"
                  : ""
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
