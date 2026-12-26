"use client";

import * as React from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";
import { Check } from "lucide-react";
import { ProgressSpine } from "./progress-spine";
import {
  YEAR_GRID_DAYS,
  YEAR_LEVEL_OPACITY,
  YearSheet,
  yearCellLevel,
} from "./year-sheet";

const WEEK_DAYS = [
  { label: "Mon", date: "11", done: 2, spend: "₹0" },
  { label: "Tue", date: "12", done: 3, spend: "₹412" },
  { label: "Wed", date: "13", done: 1, spend: "₹860" },
  { label: "Thu", date: "14", done: 2, spend: "₹240" },
  { label: "Fri", date: "15", done: 2, spend: "₹1,180" },
  { label: "Sat", date: "16", done: 1, spend: "₹620" },
  { label: "Sun", date: "17", done: 0, spend: "₹0" },
];

const WEEK_START_DAY_INDEX = 10;
const TOP_THREE = ["Finish the budget draft", "Walk after lunch", "Read 20 pages"];

function DayCard() {
  return (
    <div className="w-full max-w-[320px] rounded-xl border border-border bg-bg p-5">
      <div data-day-content>
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-marketing text-[20px] font-semibold leading-none tracking-[-0.02em] text-text">
            Tue, 12 Jan
          </p>
          <span className="text-[12px] tabular-nums text-text-muted">Day 12 of 365</span>
        </div>
        <p className="mt-5 text-[12px] text-text-muted">Top three</p>
        <ul className="mt-2 space-y-2">
          {TOP_THREE.map((item, index) => (
            <li key={item} className="flex items-center gap-2 text-[13px] text-text">
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${
                  index === 0 ? "border-accent bg-accent-solid" : "border-border bg-bg"
                }`}
              >
                {index === 0 ? (
                  <Check className="h-3 w-3 text-on-accent" strokeWidth={2} aria-hidden="true" />
                ) : null}
              </span>
              <span className={index === 0 ? "text-text-muted line-through" : undefined}>{item}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-[12px] text-text-muted">Habits ticked</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 rounded-sm bg-bg-subtle px-2 py-1 text-[12px] text-text">
              <Check className="h-3 w-3 text-success" strokeWidth={2} aria-hidden="true" />
              Reading
            </span>
            <span className="inline-flex items-center gap-1 rounded-sm bg-bg-subtle px-2 py-1 text-[12px] text-text">
              <Check className="h-3 w-3 text-success" strokeWidth={2} aria-hidden="true" />
              Walk
            </span>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
          <span className="text-[12px] text-text-muted">Spent today</span>
          <span className="text-[13px] font-medium tabular-nums text-text">₹412</span>
        </div>
      </div>
    </div>
  );
}

function WeekStrip() {
  return (
    <div className="w-full max-w-[520px]">
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {WEEK_DAYS.map((day) => {
          const active = day.date === "12";
          return (
            <div
              key={day.date}
              className={`min-w-0 rounded-lg border p-2 sm:p-3 ${
                active ? "border-accent bg-bg" : "border-border bg-bg-subtle"
              }`}
            >
              <p className="text-[12px] text-text-muted">{day.label}</p>
              <p className="mt-1 font-marketing text-[18px] font-semibold leading-none tabular-nums text-text sm:text-[22px]">
                {day.date}
              </p>
              <p className="mt-3 hidden text-[12px] tabular-nums text-text-muted sm:block">
                {day.done}/3 habits
              </p>
              <p className="mt-1 hidden text-[12px] tabular-nums text-text sm:block">{day.spend}</p>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex items-center justify-between text-[12px] text-text-muted">
        <span>Week 2, Jan 11 to 17</span>
        <span className="tabular-nums">₹3,312 spent</span>
      </div>
    </div>
  );
}

const CAPTIONS = [
  {
    title: "A day",
    body: "Top three, habits ticked, and what you spent in ₹.",
  },
  {
    title: "A week",
    body: "Seven days side by side, with a review on Friday night.",
  },
  {
    title: "A year",
    body: "Fifty-three weeks. Every square is a day you showed up.",
  },
];

const CAPTION_TITLE_CLASS =
  "font-marketing text-[clamp(2.25rem,5vw,3.5rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text";
const CAPTION_BODY_CLASS =
  "mt-3 max-w-[36ch] text-pretty text-[16px] leading-relaxed text-text-muted";

function Storyboard() {
  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 pt-12 pb-16 sm:px-8 lg:px-10 lg:pt-16 lg:pb-24">
      <p className="mb-4 text-[12px] leading-relaxed text-text-muted lg:hidden">
        Swipe between a day, a week and a year.
      </p>
      <div
        role="region"
        aria-label="A day, a week and a year. Swipe or scroll sideways."
        tabIndex={0}
        data-testid="dwy-carousel"
        className="dwy-carousel flex snap-x snap-mandatory items-start gap-4 overflow-x-auto pb-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-12 lg:overflow-visible lg:pb-0"
      >
        <article data-dwy-slide="day" className="w-full min-w-0 shrink-0 snap-center lg:w-auto">
          <DayCard />
          <p className={`mt-6 ${CAPTION_TITLE_CLASS}`}>{CAPTIONS[0].title}</p>
          <p className={CAPTION_BODY_CLASS}>{CAPTIONS[0].body}</p>
        </article>
        <article data-dwy-slide="week" className="w-full min-w-0 shrink-0 snap-center lg:w-auto">
          <WeekStrip />
          <p className={`mt-6 ${CAPTION_TITLE_CLASS}`}>{CAPTIONS[1].title}</p>
          <p className={CAPTION_BODY_CLASS}>{CAPTIONS[1].body}</p>
        </article>
        <article
          data-dwy-slide="year"
          className="w-full min-w-0 shrink-0 snap-center lg:col-span-2 lg:w-auto lg:max-w-[672px]"
        >
          <YearSheet interactive={false} />
          <p className={`mt-6 ${CAPTION_TITLE_CLASS}`}>{CAPTIONS[2].title}</p>
          <p className={CAPTION_BODY_CLASS}>{CAPTIONS[2].body}</p>
        </article>
      </div>
    </div>
  );
}

type Rect = { x: number; y: number; w: number; h: number };
type MorphGeometry = { day: Rect; week: Rect[]; target: Rect[] };

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function range(value: number, from: number, to: number): number {
  return clamp01((value - from) / (to - from));
}

function rectInStage(stage: HTMLElement, element: HTMLElement): Rect {
  const stageRect = stage.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left - stageRect.left,
    y: rect.top - stageRect.top,
    w: rect.width,
    h: rect.height,
  };
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

function ScrollScene() {
  const sceneRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const dayLayerRef = React.useRef<HTMLDivElement>(null);
  const dayCardRef = React.useRef<HTMLDivElement>(null);
  const weekLayerRef = React.useRef<HTMLDivElement>(null);
  const weekChromeRef = React.useRef<HTMLDivElement>(null);
  const weekCellsRef = React.useRef<Array<HTMLDivElement | null>>([]);
  const yearLayerRef = React.useRef<HTMLDivElement>(null);
  const captionRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  const geometryRef = React.useRef<MorphGeometry | null>(null);
  const latestProgressRef = React.useRef(0);
  const inViewRef = React.useRef(false);

  const { scrollYProgress } = useScroll({
    target: sceneRef,
    offset: ["start start", "end end"],
  });

  const applyProgress = React.useCallback((progress: number) => {
    const stage = stageRef.current;
    const geometry = geometryRef.current;
    if (!stage || !geometry) return;
    const p = clamp01(progress);
    const phase = p < 0.34 ? "day" : p < 0.64 ? "week" : "year";
    if (stage.dataset.phase !== phase) stage.dataset.phase = phase;

    const dayCard = dayCardRef.current;
    if (dayCard) {
      const move = range(p, 0, 0.34);
      const source = geometry.day;
      const target = geometry.week[1];
      if (target && source.w > 0 && source.h > 0) {
        const sourceCx = source.x + source.w / 2;
        const sourceCy = source.y + source.h / 2;
        const targetCx = target.x + target.w / 2;
        const targetCy = target.y + target.h / 2;
        const dx = (targetCx - sourceCx) * move;
        const dy = (targetCy - sourceCy) * move;
        const sx = 1 + (target.w / source.w - 1) * move;
        const sy = 1 + (target.h / source.h - 1) * move;
        dayCard.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      }
      const content = dayCard.querySelector<HTMLElement>("[data-day-content]");
      if (content) content.style.opacity = String(1 - range(p, 0.25, 0.35));
    }

    const dayLayer = dayLayerRef.current;
    if (dayLayer) dayLayer.style.opacity = String(1 - range(p, 0.27, 0.37));

    const weekLayer = weekLayerRef.current;
    if (weekLayer) weekLayer.style.opacity = String(range(p, 0.04, 0.16));

    const chrome = weekChromeRef.current;
    if (chrome) {
      const chromeFade = 1 - range(p, 0.58, 0.66);
      chrome.style.opacity = String(chromeFade);
      chrome.style.transform = `translate3d(0, ${((1 - chromeFade) * -8).toFixed(2)}px, 0)`;
    }

    const collapse = range(p, 0.6, 0.76);
    const moveToGrid = range(p, 0.73, 0.98);
    const toneIn = range(p, 0.6, 0.78);
    const cellFadeOut = 1 - range(p, 0.93, 1);

    for (let index = 0; index < WEEK_DAYS.length; index += 1) {
      const cell = weekCellsRef.current[index];
      if (!cell) continue;
      const source = geometry.week[index];
      const target = geometry.target[index];
      if (target && source.w > 0 && source.h > 0) {
        const squareHeight = source.w;
        const collapsedHeight = source.h + (squareHeight - source.h) * collapse;
        const width = source.w + (target.w - source.w) * moveToGrid;
        const height = collapsedHeight + (target.h - collapsedHeight) * moveToGrid;
        const sourceCx = source.x + source.w / 2;
        const sourceCy = source.y + source.h / 2;
        const targetCx = target.x + target.w / 2;
        const targetCy = target.y + target.h / 2;
        const dx = (targetCx - sourceCx) * moveToGrid;
        const dy = (targetCy - sourceCy) * moveToGrid;
        cell.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${(width / source.w).toFixed(4)}, ${(height / source.h).toFixed(4)})`;
      }
      const content = cell.querySelector<HTMLElement>("[data-week-content]");
      if (content) {
        const appear = index === 1 ? range(p, 0.1, 0.24) : 1;
        const contentFade = 1 - range(p, 0.6, 0.68);
        content.style.opacity = String(Math.min(appear, contentFade));
      }
      const tone = cell.querySelector<HTMLElement>("[data-week-tone]");
      if (tone) {
        const alpha = YEAR_LEVEL_OPACITY[yearCellLevel(WEEK_START_DAY_INDEX + index)] ?? 1;
        tone.style.opacity = String(toneIn * alpha);
      }
      cell.style.opacity = String(cellFadeOut);
    }

    const yearLayer = yearLayerRef.current;
    if (yearLayer) {
      const yearIn = range(p, 0.7, 0.93);
      yearLayer.style.opacity = String(yearIn);
      yearLayer.style.transform = `translate3d(0, ${((1 - yearIn) * 8).toFixed(2)}px, 0) scale(${(1 + (1 - yearIn) * 0.03).toFixed(4)})`;
    }

    const setCaption = (index: number, opacity: number, y: number, scale: number) => {
      const node = captionRefs.current[index];
      if (!node) return;
      node.style.opacity = String(opacity);
      node.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    };

    const CAPTION_TRAVEL = 120;
    const c0Out = range(p, 0.275, 0.3);
    setCaption(0, 1 - c0Out, -CAPTION_TRAVEL * c0Out, 1 - 0.02 * c0Out);

    const c1In = range(p, 0.275, 0.3);
    const c1Out = range(p, 0.67, 0.7);
    setCaption(
      1,
      c1In * (1 - c1Out),
      (1 - c1In) * CAPTION_TRAVEL - c1Out * CAPTION_TRAVEL,
      0.98 + 0.02 * c1In - 0.02 * c1Out,
    );

    const c2In = range(p, 0.67, 0.7);
    setCaption(2, c2In, (1 - c2In) * CAPTION_TRAVEL, 0.98 + 0.02 * c2In);
  }, []);

  useMotionValueEvent(scrollYProgress, "change", (value) => {
    latestProgressRef.current = value;
    if (inViewRef.current) applyProgress(value);
  });

  useIsomorphicLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const measure = () => {
      const stageNode = stageRef.current;
      const dayCard = dayCardRef.current;
      const yearLayer = yearLayerRef.current;
      if (!stageNode || !dayCard || !yearLayer) return;
      const cells = WEEK_DAYS.map((_, index) => weekCellsRef.current[index]);
      if (cells.some((cell) => !cell)) return;
      const targets: HTMLElement[] = [];
      for (let index = 0; index < WEEK_DAYS.length; index += 1) {
        const target = yearLayer.querySelector<HTMLElement>(
          `[data-day="${WEEK_START_DAY_INDEX + index}"]`,
        );
        if (!target) return;
        targets.push(target);
      }

      const animated: HTMLElement[] = [dayCard, yearLayer, ...(cells as HTMLElement[])];
      for (const node of animated) node.style.transform = "none";

      geometryRef.current = {
        day: rectInStage(stageNode, dayCard),
        week: (cells as HTMLElement[]).map((cell) => rectInStage(stageNode, cell)),
        target: targets.map((target) => rectInStage(stageNode, target)),
      };
      const current = scrollYProgress.get();
      latestProgressRef.current = current;
      applyProgress(current);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    if (dayCardRef.current) observer.observe(dayCardRef.current);
    if (weekLayerRef.current) observer.observe(weekLayerRef.current);
    if (yearLayerRef.current) observer.observe(yearLayerRef.current);
    return () => observer.disconnect();
  }, [applyProgress, scrollYProgress]);

  React.useEffect(() => {
    const node = sceneRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          inViewRef.current = entry.isIntersecting;
          if (entry.isIntersecting) applyProgress(latestProgressRef.current);
        }
      },
      { rootMargin: "120px 0px", threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [applyProgress]);

  return (
    <div ref={sceneRef} data-testid="dwy-scroll-scene" className="relative h-[220vh]">
      <div className="sticky top-16 flex min-h-[calc(100dvh-4rem)] items-center">
        <div className="mx-auto grid w-full max-w-[1280px] min-w-0 gap-6 px-5 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16 lg:px-10">
          <div className="relative flex min-h-[120px] min-w-0 items-center sm:min-h-[200px]">
            {CAPTIONS.map((caption, index) => (
              <div
                key={caption.title}
                ref={(node) => {
                  captionRefs.current[index] = node;
                }}
                data-caption={index}
                style={{
                  opacity: index === 0 ? 1 : 0,
                  transform: "translate3d(0, 0, 0) scale(1)",
                }}
                className="pointer-events-none absolute inset-0 flex flex-col justify-center"
              >
                <p className={CAPTION_TITLE_CLASS}>{caption.title}</p>
                <p className={CAPTION_BODY_CLASS}>{caption.body}</p>
              </div>
            ))}
          </div>

          <div
            ref={stageRef}
            data-testid="dwy-stage"
            data-phase="day"
            className="relative h-[340px] min-w-0 sm:h-[420px]"
          >
            <div
              ref={yearLayerRef}
              data-visual="year"
              style={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <div className="w-full min-w-0">
                <YearSheet interactive={false} />
              </div>
            </div>
            <div
              ref={weekLayerRef}
              data-visual="week"
              style={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <div className="w-full max-w-[520px]">
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {WEEK_DAYS.map((day, index) => {
                    const active = index === 1;
                    const tone = YEAR_GRID_DAYS[WEEK_START_DAY_INDEX + index]?.tone ?? "bg-area-blue";
                    return (
                      <div
                        key={day.date}
                        ref={(node) => {
                          weekCellsRef.current[index] = node;
                        }}
                        data-week-index={index}
                        style={{ transformOrigin: "center" }}
                        className={`relative min-w-0 rounded-lg border p-2 sm:p-3 ${
                          active ? "border-accent bg-bg" : "border-border bg-bg-subtle"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          data-week-tone
                          style={{ opacity: 0 }}
                          className={`pointer-events-none absolute inset-0 rounded-lg ${tone}`}
                        />
                        <div data-week-content className="relative">
                          <p className="text-[12px] text-text-muted">{day.label}</p>
                          <p className="mt-1 font-marketing text-[18px] font-semibold leading-none tabular-nums text-text sm:text-[22px]">
                            {day.date}
                          </p>
                          <p className="mt-3 hidden text-[12px] tabular-nums text-text-muted sm:block">
                            {day.done}/3 habits
                          </p>
                          <p className="mt-1 hidden text-[12px] tabular-nums text-text sm:block">
                            {day.spend}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div
                  ref={weekChromeRef}
                  data-week-chrome
                  className="mt-4 flex items-center justify-between text-[12px] text-text-muted"
                >
                  <span>Week 2, Jan 11 to 17</span>
                  <span className="tabular-nums">₹3,312 spent</span>
                </div>
              </div>
            </div>

            <div
              ref={dayLayerRef}
              data-visual="day"
              style={{ opacity: 1 }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <div
                ref={dayCardRef}
                data-shared="day-card"
                style={{ transformOrigin: "center" }}
                className="w-full max-w-[320px]"
              >
                <DayCard />
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}

export function DayWeekYear() {
  const [enhanced, setEnhanced] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 64rem)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | null = null;
    let active = true;

    const teardown = () => {
      observer?.disconnect();
      observer = null;
    };

    const sync = () => {
      teardown();
      if (!active) return;
      if (!desktopQuery.matches || motionQuery.matches) {
        setEnhanced(false);
        return;
      }
      const node = rootRef.current;
      if (!node) return;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              setEnhanced(true);
              teardown();
              break;
            }
          }
        },
        { rootMargin: "800px 0px" },
      );
      observer.observe(node);
    };

    sync();
    desktopQuery.addEventListener("change", sync);
    motionQuery.addEventListener("change", sync);
    return () => {
      active = false;
      teardown();
      desktopQuery.removeEventListener("change", sync);
      motionQuery.removeEventListener("change", sync);
    };
  }, []);

  return (
    <>
      <ProgressSpine />
      <section id="how-it-works" aria-labelledby="how-it-works-title" className="border-t border-border bg-bg">
        <div className="mx-auto w-full max-w-[1280px] px-5 pt-16 sm:px-8 lg:px-10 lg:pt-24">
          <h2
            id="how-it-works-title"
            className="min-w-0 max-w-[14ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
          >
            One day, then the whole year.
          </h2>
          <p className="mt-5 max-w-[48ch] text-pretty text-[16px] leading-relaxed text-text-muted">
            The same loop at three scales, so a single Tuesday still points at the year.
          </p>
        </div>

        <div ref={rootRef} className="relative">
          {enhanced ? <ScrollScene /> : <Storyboard />}
        </div>
      </section>
    </>
  );
}
