"use client";

import * as React from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { Check } from "lucide-react";
import { YEAR_GRID_DAYS } from "./year-sheet";

const WEEK_DAYS = [
  { label: "Mon", date: "11", done: 2, spend: "₹0" },
  { label: "Tue", date: "12", done: 3, spend: "₹412" },
  { label: "Wed", date: "13", done: 1, spend: "₹860" },
  { label: "Thu", date: "14", done: 2, spend: "₹240" },
  { label: "Fri", date: "15", done: 2, spend: "₹1,180" },
  { label: "Sat", date: "16", done: 1, spend: "₹620" },
  { label: "Sun", date: "17", done: 0, spend: "₹0" },
];

const TOP_THREE = ["Finish the budget draft", "Walk after lunch", "Read 20 pages"];

function DayCard() {
  return (
    <div className="w-full max-w-[320px] rounded-xl border border-border bg-bg p-5">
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

function YearMini() {
  return (
    <div className="w-full max-w-[520px] min-w-0">
      <div className="grid grid-cols-[repeat(53,minmax(0,1fr))] gap-[2px]">
        {YEAR_GRID_DAYS.map((day) => (
          <span
            key={day.dayIndex}
            className={`block aspect-square w-full rounded-[2px] ${day.tone} ${
              day.dayIndex === 0 ? "ring-1 ring-accent ring-offset-1 ring-offset-bg" : ""
            }`}
          />
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between text-[12px] text-text-muted">
        <span>2027</span>
        <span>Every square is a day</span>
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

function Caption({
  index,
  style,
}: {
  index: number;
  style?: React.ComponentProps<typeof motion.div>["style"];
}) {
  const caption = CAPTIONS[index];
  return (
    <motion.div data-caption={index} style={style} className="absolute inset-0">
      <h3 className="font-marketing text-[36px] font-semibold leading-[1.02] tracking-[-0.03em] text-text sm:text-[44px]">
        {caption.title}
      </h3>
      <p className="mt-3 max-w-[36ch] text-pretty text-[15px] leading-relaxed text-text-muted">
        {caption.body}
      </p>
    </motion.div>
  );
}

function StaticStoryboard() {
  return (
    <div className="grid gap-10 md:grid-cols-3">
      <div className="min-w-0">
        <DayCard />
        <h3 className="mt-6 font-marketing text-[24px] font-semibold leading-tight tracking-[-0.02em] text-text">
          {CAPTIONS[0].title}
        </h3>
        <p className="mt-2 text-pretty text-[14px] leading-relaxed text-text-muted">
          {CAPTIONS[0].body}
        </p>
      </div>
      <div className="min-w-0">
        <WeekStrip />
        <h3 className="mt-6 font-marketing text-[24px] font-semibold leading-tight tracking-[-0.02em] text-text">
          {CAPTIONS[1].title}
        </h3>
        <p className="mt-2 text-pretty text-[14px] leading-relaxed text-text-muted">
          {CAPTIONS[1].body}
        </p>
      </div>
      <div className="min-w-0">
        <YearMini />
        <h3 className="mt-6 font-marketing text-[24px] font-semibold leading-tight tracking-[-0.02em] text-text">
          {CAPTIONS[2].title}
        </h3>
        <p className="mt-2 text-pretty text-[14px] leading-relaxed text-text-muted">
          {CAPTIONS[2].body}
        </p>
      </div>
    </div>
  );
}

function ScrollScene() {
  const sceneRef = React.useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: sceneRef,
    offset: ["start start", "end end"],
  });

  const dayOpacity = useTransform(scrollYProgress, [0, 0.27, 0.3], [1, 1, 0]);
  const dayScale = useTransform(scrollYProgress, [0, 0.3], [1, 0.82]);
  const weekOpacity = useTransform(scrollYProgress, [0.35, 0.38, 0.62, 0.65], [0, 1, 1, 0]);
  const weekScale = useTransform(
    scrollYProgress,
    [0.35, 0.38, 0.62, 0.65],
    [0.86, 1, 1, 0.86],
  );
  const yearOpacity = useTransform(scrollYProgress, [0.7, 0.73, 1], [0, 1, 1]);
  const yearScale = useTransform(scrollYProgress, [0.7, 0.73, 1], [0.86, 1, 1]);

  const cap1Opacity = useTransform(scrollYProgress, [0, 0.27, 0.3], [1, 1, 0]);
  const cap2Opacity = useTransform(scrollYProgress, [0.35, 0.38, 0.62, 0.65], [0, 1, 1, 0]);
  const cap3Opacity = useTransform(scrollYProgress, [0.7, 0.73, 1], [0, 1, 1]);
  const cap1Y = useTransform(scrollYProgress, [0, 0.3], [0, -14]);
  const cap2Y = useTransform(scrollYProgress, [0.35, 0.38, 0.62, 0.65], [14, 0, 0, -14]);
  const cap3Y = useTransform(scrollYProgress, [0.7, 0.73, 1], [14, 0, 0]);

  return (
    <div ref={sceneRef} className="relative h-[220vh]">
      <div className="sticky top-16 flex min-h-[calc(100dvh-4rem)] items-center">
        <div className="mx-auto grid w-full max-w-[1280px] min-w-0 gap-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12 lg:px-10">
          <div className="relative min-h-[188px] min-w-0 sm:min-h-[200px]">
            <Caption index={0} style={{ opacity: cap1Opacity, y: cap1Y }} />
            <Caption index={1} style={{ opacity: cap2Opacity, y: cap2Y }} />
            <Caption index={2} style={{ opacity: cap3Opacity, y: cap3Y }} />
          </div>
          <div className="relative h-[380px] min-w-0 sm:h-[420px]">
            <motion.div
              data-visual="day"
              style={{ opacity: dayOpacity, scale: dayScale }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <DayCard />
            </motion.div>
            <motion.div
              data-visual="week"
              style={{ opacity: weekOpacity, scale: weekScale }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <WeekStrip />
            </motion.div>
            <motion.div
              data-visual="year"
              style={{ opacity: yearOpacity, scale: yearScale }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <YearMini />
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DayWeekYear() {
  const reduced = useReducedMotion();
  const [enhanced, setEnhanced] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (reduced) return;
    const node = rootRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const alreadyInView = rect.top < window.innerHeight && rect.bottom > 0;
    if (alreadyInView) return;
    const onScroll = () => {
      if (window.scrollY > 0) {
        setEnhanced(true);
        window.removeEventListener("scroll", onScroll);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [reduced]);

  return (
    <section id="how-it-works" aria-labelledby="how-it-works-title" className="bg-bg">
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
        {enhanced && !reduced ? (
          <ScrollScene />
        ) : (
          <div className="mx-auto w-full max-w-[1280px] px-5 pt-12 pb-16 sm:px-8 lg:px-10 lg:pt-16 lg:pb-24">
            <StaticStoryboard />
          </div>
        )}
      </div>
    </section>
  );
}
