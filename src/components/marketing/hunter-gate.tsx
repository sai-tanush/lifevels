"use client";

import * as React from "react";

const RANKS = ["E", "D", "C", "B", "A", "S"] as const;
const RANK_HEIGHTS = ["h-10", "h-12", "h-16", "h-20", "h-24", "h-28"] as const;
const XP_ITEMS = ["Workouts", "Sets and PRs", "Daily quests", "Strava runs"] as const;

export function HunterGate() {
  const sectionRef = React.useRef<HTMLElement>(null);
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);
  const [litCount, setLitCount] = React.useState<number>(RANKS.length);

  React.useEffect(() => {
    const section = sectionRef.current;
    const overlay = overlayRef.current;
    const bar = barRef.current;
    if (!section) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof Element === "undefined" || typeof Element.prototype.animate !== "function") return;

    const rect = section.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) return;

    let frame = 0;
    let started = false;
    let barAnimation: Animation | null = null;

    function start() {
      if (started) return;
      started = true;
      setLitCount(0);
      if (overlay) overlay.style.transform = "scaleY(1)";
      if (bar) bar.style.transform = "scaleX(0)";
      if (overlay) {
        const reveal = overlay.animate(
          [{ transform: "scaleY(1)" }, { transform: "scaleY(0)" }],
          { duration: 760, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" },
        );
        reveal.onfinish = () => {
          overlay.style.transform = "scaleY(0)";
        };
      }
      if (bar) {
        barAnimation = bar.animate(
          [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
          { duration: 1500, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" },
        );
      }
      const startedAt = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / 1500);
        setLitCount(Math.max(1, Math.min(RANKS.length, Math.ceil(progress * RANKS.length))));
        if (progress < 1) {
          frame = requestAnimationFrame(tick);
        } else {
          setLitCount(RANKS.length);
          if (bar) bar.style.transform = "scaleX(1)";
        }
      };
      frame = requestAnimationFrame(tick);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            start();
            observer.disconnect();
          }
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(section);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      barAnimation?.cancel();
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      id="hunter-system"
      aria-labelledby="hunter-title"
      className="relative isolate overflow-clip bg-hunter-bg"
    >
      <div
        ref={overlayRef}
        aria-hidden="true"
        style={{ transform: "scaleY(0)" }}
        className="pointer-events-none absolute inset-0 z-20 origin-top bg-bg"
      />
      <div className="relative z-10 mx-auto w-full max-w-[1280px] px-5 py-16 sm:px-8 lg:px-10 lg:py-24">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
          <div className="min-w-0">
            <h2
              id="hunter-title"
              className="min-w-0 max-w-[11ch] break-words font-marketing text-[clamp(2.5rem,5.6vw,4.5rem)] font-extrabold leading-[0.95] tracking-[-0.04em] text-hunter-text"
            >
              Every session becomes XP.
            </h2>
            <p className="mt-6 max-w-[42ch] text-pretty text-[16px] leading-relaxed text-hunter-muted">
              Workouts, sets, PRs, daily quests and Strava runs become XP. Climb from E to S rank in
              the blue Hunter System while the rest of Lifevels stays quiet.
            </p>
          </div>

          <div className="min-w-0 border border-hunter-accent/35 bg-hunter-panel p-6 sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-marketing text-[22px] font-semibold leading-none tracking-[-0.02em] text-hunter-text">
                Rank ladder
              </p>
              <p className="text-[13px] text-hunter-muted">Train, log, level up</p>
            </div>

            <div
              role="img"
              aria-label="Rank ladder from E to S that climbs as experience fills."
              className="mt-8 flex items-end gap-2 sm:gap-3"
            >
              {RANKS.map((rank, index) => {
                const lit = index < litCount;
                const top = index === RANKS.length - 1;
                const litClasses = `border-hunter-accent bg-hunter-accent/10 text-hunter-text${
                  top ? " rank-glow" : ""
                }`;
                return (
                  <span
                    key={rank}
                    className={`flex min-w-0 flex-1 items-end justify-center border pb-2 font-marketing text-[20px] font-extrabold leading-none transition-colors duration-200 ease-out ${RANK_HEIGHTS[index]} ${
                      lit ? litClasses : "border-hunter-accent/20 bg-hunter-bg text-hunter-muted"
                    }`}
                  >
                    {rank}
                  </span>
                );
              })}
            </div>

            <div className="mt-8" aria-hidden="true">
              <div className="flex items-center justify-between text-[12px] text-hunter-muted">
                <span>XP</span>
                <span>E to S</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden border border-hunter-accent/30 bg-hunter-bg">
                <div
                  ref={barRef}
                  style={{ transform: "scaleX(1)" }}
                  className="h-full w-full origin-left bg-hunter-accent"
                />
              </div>
            </div>

            <ul className="mt-8 grid grid-cols-2 gap-px border border-hunter-accent/20 bg-hunter-accent/20 text-[13px] text-hunter-text">
              {XP_ITEMS.map((item) => (
                <li key={item} className="bg-hunter-panel px-3 py-3">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
