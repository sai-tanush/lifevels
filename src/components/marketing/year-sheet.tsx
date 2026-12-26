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
const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const FIRST_DAY_OFFSET = 4;
const DAY_COUNT = 365;
const GRID_COLUMNS = 53;
const HOVER_TOOLTIP_DELAY_MS = 800;
const SWEEP_FALLBACK_MS = 1950;
const FILL_DELAY_STEP_MS = 4.3;

export type YearLevel = 0 | 1 | 2 | 3;

export const YEAR_LEVEL_OPACITY: Record<YearLevel, number> = {
  0: 0,
  1: 0.38,
  2: 0.68,
  3: 1,
};

const EXAMPLE_ENTRIES = [
  "Set up your year",
  "Walk after lunch",
  "Read 20 pages",
  "Finish the budget draft",
  "Log a gym set",
  "Plan tomorrow's top three",
  "Review the week",
  "Cook a proper dinner",
  "Track today's spend",
  "Write three journal lines",
  "Take a 20 minute walk",
  "Call home",
] as const;

function hash32(value: number): number {
  let hash = Math.imul(value + 1, 2654435761) >>> 0;
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822519) >>> 0;
  hash ^= hash >>> 13;
  return hash >>> 0;
}

function toneFor(dayIndex: number): string {
  let hash = Math.imul(dayIndex + 1, 2654435761) >>> 0;
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822519) >>> 0;
  hash ^= hash >>> 13;
  return AREA_TONES[hash % AREA_TONES.length];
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

function levelFor(dayIndex: number): YearLevel {
  if (dayIndex === 0) return 3;
  return ((hash32(dayIndex + 17) % 3) + 1) as YearLevel;
}

export const YEAR_CELL_LEVELS: readonly YearLevel[] = Array.from({ length: DAY_COUNT }, (_, dayIndex) =>
  levelFor(dayIndex),
);

export function yearCellLevel(dayIndex: number): YearLevel {
  return YEAR_CELL_LEVELS[dayIndex] ?? 0;
}

const SCATTER = Array.from({ length: DAY_COUNT }, (_, dayIndex) => {
  const day = YEAR_GRID_DAYS[dayIndex];
  const h1 = hash32(dayIndex * 3 + 1);
  const h2 = hash32(dayIndex * 3 + 2);
  const h3 = hash32(dayIndex * 3 + 3);
  const angle = (h1 / 0xffffffff) * Math.PI * 2;
  const radius = 18 + (h2 / 0xffffffff) * 42;
  const x = Math.cos(angle) * radius;
  const y = Math.sin(angle) * radius * 0.72;
  const rotate = (h3 % 25) - 12;
  const scale = 0.5 + ((h2 >>> 9) % 25) / 100;
  const delay = day.col * 11.5 + day.row * 1.1;
  return { x, y, rotate, scale, delay };
});

function dateParts(dayIndex: number) {
  let remaining = dayIndex;
  let month = 0;
  while (month < MONTH_LENGTHS.length - 1 && remaining >= MONTH_LENGTHS[month]) {
    remaining -= MONTH_LENGTHS[month];
    month += 1;
  }
  return {
    dayOfMonth: remaining + 1,
    monthName: MONTH_NAMES[month],
    weekday: WEEKDAY_NAMES[(dayIndex + FIRST_DAY_OFFSET) % 7],
  };
}

function dateLabel(dayIndex: number): string {
  const parts = dateParts(dayIndex);
  return `${parts.weekday} ${parts.dayOfMonth} ${parts.monthName}`;
}

function exampleEntryFor(dayIndex: number): string {
  if (dayIndex === 0) return EXAMPLE_ENTRIES[0];
  if (dayIndex === 11) return EXAMPLE_ENTRIES[1];
  const index = (hash32(dayIndex * 5 + 23) >>> 7) % EXAMPLE_ENTRIES.length;
  return EXAMPLE_ENTRIES[index];
}

function cellAriaLabel(dayIndex: number, level: YearLevel): string {
  return `${dateLabel(dayIndex)}. Example entry: ${exampleEntryFor(dayIndex)}. Level ${level} of 3. Press Enter or Space to change level.`;
}

type YearSheetProps = {
  interactive?: boolean;
  sweep?: boolean;
  className?: string;
};

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

export function YearSheet({ interactive = true, sweep = false, className }: YearSheetProps) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const tooltipRef = React.useRef<HTMLDivElement>(null);
  const breathRef = React.useRef<HTMLDivElement>(null);

  const [levels, setLevels] = React.useState<YearLevel[]>(() => [...YEAR_CELL_LEVELS]);
  const [activeDay, setActiveDay] = React.useState(0);

  const [inView, setInView] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [finished, setFinished] = React.useState(false);

  const [hoverDay, setHoverDay] = React.useState<number | null>(null);
  const [showHoverTooltip, setShowHoverTooltip] = React.useState(false);
  const [focusDay, setFocusDay] = React.useState<number | null>(null);
  const [dismissed, setDismissed] = React.useState(false);
  const [announcement, setAnnouncement] = React.useState("");
  const [tipPos, setTipPos] = React.useState<{ x: number; y: number; below: boolean } | null>(null);

  const [magnetic, setMagnetic] = React.useState(false);
  const [reduced, setReduced] = React.useState(false);

  const hoverDayRef = React.useRef<number | null>(null);
  const hoverTimerRef = React.useRef<number | null>(null);
  const visibleRef = React.useRef(false);
  const reducedRef = React.useRef(false);
  const magneticRef = React.useRef(false);
  const pointerRef = React.useRef<{ x: number; y: number } | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const activeCellsRef = React.useRef<Set<number>>(new Set());
  const metricsRef = React.useRef({ cell: 0, gap: 3, width: 0 });

  const visibleDay = dismissed ? null : (focusDay ?? (showHoverTooltip ? hoverDay : null));
  const hotDay = hoverDay ?? focusDay;

  const resetRafRef = React.useRef<number | null>(null);

  const clearMagnetic = React.useCallback(() => {
    pointerRef.current = null;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (resetRafRef.current !== null) {
      window.cancelAnimationFrame(resetRafRef.current);
      resetRafRef.current = null;
    }
    const grid = gridRef.current;
    const indices = Array.from(activeCellsRef.current);
    activeCellsRef.current = new Set();
    const reset = () => {
      if (!grid) return;
      for (const index of indices) {
        const node = grid.children[index] as HTMLElement | undefined;
        if (node) {
          node.style.transform = "";
          node.style.zIndex = "";
        }
      }
    };
    if (magneticRef.current) {
      magneticRef.current = false;
      setMagnetic(false);
      resetRafRef.current = window.requestAnimationFrame(() => {
        resetRafRef.current = null;
        reset();
      });
    } else {
      reset();
    }
  }, []);

  const applyMagnetic = React.useCallback(() => {
    rafRef.current = null;
    const grid = gridRef.current;
    const pointer = pointerRef.current;
    const metrics = metricsRef.current;
    if (!grid || !pointer || metrics.cell <= 0 || !visibleRef.current) return;

    const rect = grid.getBoundingClientRect();
    const { cell, gap } = metrics;
    const step = cell + gap;
    const radius = Math.min(108, Math.max(54, cell * 9));
    const previous = activeCellsRef.current;
    const next = new Set<number>();
    const nodes = grid.children;

    for (let index = 0; index < YEAR_GRID_DAYS.length; index += 1) {
      const day = YEAR_GRID_DAYS[index];
      const cx = rect.left + day.col * step + cell / 2;
      const cy = rect.top + day.row * step + cell / 2;
      const dx = pointer.x - cx;
      const dy = pointer.y - cy;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const node = nodes[index] as HTMLElement | undefined;
      if (!node) continue;

      if (distance < radius) {
        const falloff = Math.pow(1 - distance / radius, 2);
        if (falloff > 0.015) {
          const lift = falloff * 4.5;
          const tx = dx * 0.12 * falloff;
          const ty = dy * 0.1 * falloff - lift;
          const scale = 1 + falloff * 0.38;
          node.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
          node.style.zIndex = falloff > 0.35 ? "5" : "";
          next.add(index);
          continue;
        }
      }

      if (previous.has(index)) {
        node.style.transform = "";
        node.style.zIndex = "";
      }
    }

    activeCellsRef.current = next;
  }, []);

  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      reducedRef.current = query.matches;
      setReduced(query.matches);
      if (query.matches) clearMagnetic();
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [clearMagnetic]);

  React.useEffect(() => {
    if (!interactive) return;
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      const rect = grid.getBoundingClientRect();
      const gap = Number.parseFloat(window.getComputedStyle(grid).columnGap) || 3;
      const cell = (rect.width - gap * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
      metricsRef.current = { cell, gap, width: rect.width };
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [interactive]);

  useIsomorphicLayoutEffect(() => {
    if (!interactive) return;
    const node = rootRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const visible = entry.isIntersecting;
          visibleRef.current = visible;
          setInView(visible);
          setPaused(!visible);
          if (!visible) clearMagnetic();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [interactive, clearMagnetic]);

  React.useEffect(() => {
    if (!interactive || !sweep || !inView || reduced || finished) return;
    const node = rootRef.current;
    if (!node) return;
    const lastFill = node.querySelector<HTMLElement>(
      `[data-day="${DAY_COUNT - 1}"] .year-cell-fill`,
    );
    let done = false;
    const markFinished = () => {
      if (done) return;
      done = true;
      setFinished(true);
    };
    const onAnimationEnd = (event: AnimationEvent) => {
      if (event.animationName === "year-fill-sweep") markFinished();
    };
    lastFill?.addEventListener("animationend", onAnimationEnd);
    const timer = window.setTimeout(markFinished, SWEEP_FALLBACK_MS);
    return () => {
      window.clearTimeout(timer);
      lastFill?.removeEventListener("animationend", onAnimationEnd);
    };
  }, [interactive, sweep, inView, reduced, finished]);

  React.useEffect(() => {
    if (!interactive || !sweep || !inView || !finished || reduced) return;
    const grid = gridRef.current;
    const band = breathRef.current;
    if (!grid || !band) return;
    let raf = 0;
    const startedAt = performance.now();
    const BAND_RATIO = 0.18;

    const tick = (now: number) => {
      raf = window.requestAnimationFrame(tick);
      if (!visibleRef.current || reducedRef.current) return;
      const rect = grid.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pointer = pointerRef.current;
      const ratio = pointer
        ? Math.min(1, Math.max(0, (pointer.x - rect.left) / rect.width))
        : 0.5;
      const time = (now - startedAt) / 1000;
      const phase = ratio * Math.PI * 2;
      const wave = 0.5 + 0.42 * Math.sin(time * 0.55 + phase);
      const bandWidth = rect.width * BAND_RATIO;
      const x = wave * Math.max(0, rect.width - bandWidth);
      band.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
      band.style.opacity = (0.2 + 0.25 * (0.5 + 0.5 * Math.sin(time * 0.32 + phase * 0.5))).toFixed(3);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [interactive, sweep, inView, finished, reduced]);

  React.useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (resetRafRef.current !== null) window.cancelAnimationFrame(resetRafRef.current);
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (!interactive || visibleDay === null) {
      setTipPos(null);
      return;
    }
    const root = rootRef.current;
    const grid = gridRef.current;
    const tooltip = tooltipRef.current;
    if (!root || !grid) return;
    const cell = grid.children[visibleDay] as HTMLElement | undefined;
    if (!cell) return;
    const wrapRect = root.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    const tipWidth = tooltip?.offsetWidth ?? 190;
    const tipHeight = tooltip?.offsetHeight ?? 48;
    const rawX = cellRect.left - wrapRect.left + cellRect.width / 2;
    const minX = tipWidth / 2 + 4;
    const maxX = Math.max(minX, wrapRect.width - tipWidth / 2 - 4);
    const x = Math.min(Math.max(rawX, minX), maxX);
    const cellTop = cellRect.top - wrapRect.top;
    const cellBottom = cellTop + cellRect.height;
    const below = cellTop - tipHeight - 10 < 0;
    const y = below ? cellBottom + 8 : cellTop - 8;
    setTipPos((previous) =>
      previous && previous.x === x && previous.y === y && previous.below === below
        ? previous
        : { x, y, below },
    );
  }, [interactive, visibleDay, levels]);

  function dayAtPoint(clientX: number, clientY: number): number | null {
    const grid = gridRef.current;
    const metrics = metricsRef.current;
    if (!grid || metrics.cell <= 0) return null;
    const rect = grid.getBoundingClientRect();
    const step = metrics.cell + metrics.gap;
    const col = Math.floor((clientX - rect.left) / step);
    const row = Math.floor((clientY - rect.top) / step);
    if (col < 0 || col >= GRID_COLUMNS || row < 0 || row >= 7) return null;
    const dayIndex = col * 7 + row - FIRST_DAY_OFFSET;
    return dayIndex >= 0 && dayIndex < DAY_COUNT ? dayIndex : null;
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!interactive || event.pointerType === "touch") return;
    const day = dayAtPoint(event.clientX, event.clientY);
    if (day !== null && hoverDayRef.current !== day) {
      hoverDayRef.current = day;
      setHoverDay(day);
      setDismissed(false);
      setShowHoverTooltip(false);
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
      const delay = reducedRef.current ? 0 : HOVER_TOOLTIP_DELAY_MS;
      hoverTimerRef.current = window.setTimeout(() => {
        setShowHoverTooltip(true);
      }, delay);
    }
    if (reducedRef.current || !visibleRef.current) return;
    pointerRef.current = { x: event.clientX, y: event.clientY };
    if (!magneticRef.current) {
      magneticRef.current = true;
      setMagnetic(true);
      if (resetRafRef.current !== null) {
        window.cancelAnimationFrame(resetRafRef.current);
        resetRafRef.current = null;
      }
    }
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(applyMagnetic);
    }
  }

  function handlePointerLeave() {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    hoverDayRef.current = null;
    setHoverDay(null);
    setShowHoverTooltip(false);
    clearMagnetic();
  }

  function handleGridFocus(event: React.FocusEvent<HTMLDivElement>) {
    if (!interactive) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-day]");
    if (!target) return;
    const day = Number(target.dataset.day);
    if (Number.isNaN(day)) return;
    setActiveDay(day);
    setFocusDay(day);
    setDismissed(false);
  }

  function handleGridBlur(event: React.FocusEvent<HTMLDivElement>) {
    if (!interactive) return;
    const next = event.relatedTarget as Node | null;
    if (next && gridRef.current?.contains(next)) return;
    setFocusDay(null);
  }

  function cycleLevel(day: number) {
    const current = levels[day] ?? 0;
    const next = ((current + 1) % 4) as YearLevel;
    setLevels((previous) => {
      const copy = [...previous];
      copy[day] = next;
      return copy;
    });
    setAnnouncement(`${dateLabel(day)}: level ${next} of 3.`);
  }

  function handleGridClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!interactive) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-day]");
    if (!target) return;
    const day = Number(target.dataset.day);
    if (Number.isNaN(day)) return;
    cycleLevel(day);
    (target as HTMLButtonElement).focus({ preventScroll: true });
  }

  function handleGridKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!interactive) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-day]");
    if (!target) return;
    const day = Number(target.dataset.day);
    if (Number.isNaN(day)) return;

    let next: number | null = null;
    if (event.key === "ArrowLeft") next = Math.max(0, day - 1);
    else if (event.key === "ArrowRight") next = Math.min(DAY_COUNT - 1, day + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, day - 7);
    else if (event.key === "ArrowDown") next = Math.min(DAY_COUNT - 1, day + 7);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = DAY_COUNT - 1;
    else if (event.key === "Escape") {
      setDismissed(true);
      return;
    }
    if (next === null) return;

    event.preventDefault();
    setActiveDay(next);
    const nextNode = gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`);
    nextNode?.focus({ preventScroll: true });
  }

  const monthRow = (
    <div className="grid grid-cols-[repeat(53,minmax(0,1fr))] gap-[2px] pb-2 sm:gap-[3px]" aria-hidden="true">
      {MONTHS.map((month) => (
        <span
          key={month.name}
          style={{ gridColumnStart: month.col + 1, gridRowStart: 1 }}
          className="whitespace-nowrap text-[12px] leading-none text-text-muted"
        >
          {month.name}
        </span>
      ))}
    </div>
  );

  if (!interactive) {
    return (
      <div
        aria-hidden="true"
        className={`year-sheet min-w-0 select-none${className ? ` ${className}` : ""}`}
      >
        {monthRow}
        <div className="grid grid-cols-[repeat(53,minmax(0,1fr))] gap-[2px] sm:gap-[3px]">
          {YEAR_GRID_DAYS.map((day) => {
            const level = yearCellLevel(day.dayIndex);
            const alpha = YEAR_LEVEL_OPACITY[level];
            const fillStyle = {
              opacity: alpha,
              "--fill-alpha": alpha,
              "--fill-delay": `${Math.round(day.dayIndex * FILL_DELAY_STEP_MS)}ms`,
            } as React.CSSProperties;
            return (
              <span
                key={day.dayIndex}
                data-day={day.dayIndex}
                data-level={level}
                style={{ gridColumnStart: day.col + 1, gridRowStart: day.row + 1 }}
                className={`year-cell relative block aspect-square w-full rounded-[2px] bg-bg-muted ${
                  day.dayIndex === 0 ? "z-10" : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  style={fillStyle}
                  className={`year-cell-fill pointer-events-none absolute inset-0 block rounded-[2px] ${
                    day.dayIndex === 0 ? "bg-accent" : day.tone
                  }`}
                />
                {day.dayIndex === 0 ? (
                  <span
                    aria-hidden="true"
                    className="year-first-ring pointer-events-none absolute -inset-[3px] rounded-[3px] border-2 border-accent"
                  />
                ) : null}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  const rootClassName = [
    "year-sheet",
    "relative min-w-0 select-none",
    sweep ? "year-sheet--sweep" : "",
    paused ? "year-sheet--paused" : "",
    magnetic ? "is-magnetic" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const sweepState =
    !sweep || reduced ? "off" : finished ? "done" : inView ? "running" : "idle";

  return (
    <div
      ref={rootRef}
      data-testid="year-sheet"
      data-sweep-state={sweepState}
      className={rootClassName}
    >
      {monthRow}
      <div className="relative">
        <div
          ref={gridRef}
          role="group"
          aria-label="Example 2027 year grid"
          aria-describedby="year-sheet-hint"
          className="grid grid-cols-[repeat(53,minmax(0,1fr))] gap-[2px] sm:gap-[3px]"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onClick={handleGridClick}
          onKeyDown={handleGridKeyDown}
          onFocus={handleGridFocus}
          onBlur={handleGridBlur}
        >
          {YEAR_GRID_DAYS.map((day) => {
            const level = levels[day.dayIndex] ?? 0;
            const alpha = YEAR_LEVEL_OPACITY[level];
            const scatter = SCATTER[day.dayIndex];
            const cellStyle = {
              gridColumnStart: day.col + 1,
              gridRowStart: day.row + 1,
              "--scatter-x": `${scatter.x.toFixed(1)}px`,
              "--scatter-y": `${scatter.y.toFixed(1)}px`,
              "--scatter-r": `${scatter.rotate}deg`,
              "--scatter-s": scatter.scale.toFixed(3),
              "--assemble-delay": `${scatter.delay.toFixed(1)}ms`,
            } as React.CSSProperties;
            const fillStyle = {
              opacity: alpha,
              "--fill-alpha": alpha,
              "--fill-delay": `${Math.round(day.dayIndex * FILL_DELAY_STEP_MS)}ms`,
            } as React.CSSProperties;
            return (
              <button
                key={day.dayIndex}
                type="button"
                data-day={day.dayIndex}
                data-level={level}
                data-hot={hotDay === day.dayIndex ? "true" : undefined}
                tabIndex={day.dayIndex === activeDay ? 0 : -1}
                aria-label={cellAriaLabel(day.dayIndex, level)}
                style={cellStyle}
                className={`year-cell relative block aspect-square w-full cursor-pointer appearance-none rounded-[2px] border-0 bg-bg-muted p-0 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  day.dayIndex === 0 ? "z-10" : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  style={fillStyle}
                  className={`year-cell-fill pointer-events-none absolute inset-0 block rounded-[2px] ${
                    day.dayIndex === 0 ? "bg-accent" : day.tone
                  }`}
                />
                {day.dayIndex === 0 ? (
                  <span
                    aria-hidden="true"
                    className="year-first-ring pointer-events-none absolute -inset-[3px] rounded-[3px] border-2 border-accent"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        {interactive && sweep && inView && finished && !reduced ? (
          <div aria-hidden="true" className="year-breath">
            <div ref={breathRef} className="year-breath-band" style={{ opacity: 0.2 }}>
              <span />
              <span />
              <span />
            </div>
          </div>
        ) : null}
      </div>

      {visibleDay !== null ? (
        <div
          ref={tooltipRef}
          aria-hidden="true"
          data-testid="year-tooltip"
          style={{
            transform: tipPos
              ? `translate3d(${tipPos.x.toFixed(1)}px, ${tipPos.y.toFixed(1)}px, 0) translate(-50%, ${tipPos.below ? "0" : "-100%"})`
              : "translate3d(-9999px, 0, 0)",
            opacity: tipPos ? 1 : 0,
          }}
          className="year-tooltip pointer-events-none absolute left-0 top-0 z-40 w-max max-w-[220px] rounded-md border border-border bg-bg px-2.5 py-2 text-left text-[12px] leading-snug text-text shadow-[var(--shadow-popover)]"
        >
          <p className="font-medium tabular-nums">{dateLabel(visibleDay)}</p>
          <p className="mt-0.5 text-text-muted">Example entry: {exampleEntryFor(visibleDay)}</p>
        </div>
      ) : null}

      <p id="year-sheet-hint" className="sr-only">
        Example data. Use the arrow keys to move between days, and Enter or Space to change a day
        from empty to level 1, 2 or 3.
      </p>
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}

export function YearSheetFigure() {
  return (
    <figure className="min-w-0">
      <YearSheet interactive sweep />
      <figcaption className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-text-muted">
        <span
          aria-hidden="true"
          className="inline-block h-3 w-3 rounded-[2px] bg-accent ring-2 ring-accent ring-offset-2 ring-offset-bg"
        />
        <span>Starts 1 Jan 2027</span>
      </figcaption>
      <p className="mt-1.5 text-[12px] leading-relaxed text-text-muted">
        Example data. Click a day or press Enter to change its level; arrow keys move across the
        grid.
      </p>
    </figure>
  );
}
