"use client";

import * as React from "react";

const RANKS = ["E", "D", "C", "B", "A", "S"] as const;
const RANK_HEIGHTS = ["h-10", "h-14", "h-20", "h-24", "h-28", "h-36"] as const;
const XP_ITEMS = ["Workouts", "Sets and PRs", "Daily quests", "Strava runs"] as const;

export function HunterGate() {
  const sectionRef = React.useRef<HTMLElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const section = sectionRef.current;
    const bar = barRef.current;
    if (!section || !bar) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof Element === "undefined" || typeof Element.prototype.animate !== "function") return;

    const rect = section.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) return;

    let barAnimation: Animation | null = null;
    let started = false;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || started) continue;
          started = true;
          observer.disconnect();
          bar.style.transform = "scaleX(0)";
          barAnimation = bar.animate(
            [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
            { duration: 1400, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" },
          );
          barAnimation.onfinish = () => {
            bar.style.transform = "scaleX(1)";
          };
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(section);

    return () => {
      observer.disconnect();
      barAnimation?.cancel();
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      id="hunter-system"
      aria-labelledby="hunter-title"
      className="border-t border-border bg-bg"
    >
      <div className="mx-auto grid w-full max-w-[1280px] gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-16 lg:px-10 lg:py-24">
        <div className="min-w-0">
          <h2
            id="hunter-title"
            className="min-w-0 max-w-[12ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
          >
            Every session becomes XP.
          </h2>
          <p className="mt-5 max-w-[42ch] text-pretty text-[16px] leading-relaxed text-text-muted">
            Workouts, sets, PRs, daily quests and Strava runs become XP. Climb from E to S rank
            while the rest of Lifevels stays quiet.
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-bg-subtle p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-[13px] leading-none text-text-muted">
              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-hunter-accent" />
              Hunter mode
            </p>
            <p className="text-[12px] text-text-muted">Train, log, level up</p>
          </div>

          <div
            role="img"
            aria-label="Rank ladder from E to S drawn as ascending outlined steps, with S filled in the accent colour."
            className="mt-8 flex items-end gap-2 sm:gap-3"
          >
            {RANKS.map((rank, index) => {
              const top = index === RANKS.length - 1;
              return (
                <span
                  key={rank}
                  className={`flex min-w-0 flex-1 items-start justify-center rounded-md border pt-3 font-marketing text-[20px] font-extrabold leading-none ${
                    RANK_HEIGHTS[index]
                  } ${
                    top
                      ? "border-accent bg-accent text-on-accent"
                      : "border-border bg-transparent text-text"
                  }`}
                >
                  {rank}
                </span>
              );
            })}
          </div>

          <div className="mt-8" aria-hidden="true">
            <div className="flex items-center justify-between text-[12px] text-text-muted">
              <span>XP</span>
              <span>E to S</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-bg-muted">
              <div
                ref={barRef}
                style={{ transform: "scaleX(1)" }}
                className="h-full w-full origin-left rounded-[2px] bg-accent"
              />
            </div>
          </div>

          <ul className="mt-8 border-t border-border">
            {XP_ITEMS.map((item) => (
              <li key={item} className="border-b border-border py-4 text-[16px] leading-snug text-text">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
