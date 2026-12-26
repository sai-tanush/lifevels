"use client";

import * as React from "react";
import { OpenAppCta } from "@/components/marketing/open-app-cta";

const RANKS = ["E", "D", "C", "B", "A", "S"] as const;
const RANK_HEIGHTS = ["h-10", "h-14", "h-20", "h-24", "h-28", "h-36"] as const;
const RANK_THRESHOLDS = [0, 30, 55, 80, 105, 140] as const;
const START_XP = 20;
const XP_PER_SET = 10;
const MAX_XP = RANK_THRESHOLDS[RANK_THRESHOLDS.length - 1];
const XP_ITEMS = ["Workouts", "Sets and PRs", "Daily quests", "Strava runs"] as const;

const EASE_OUT_FALLBACK = "cubic-bezier(0.16, 1, 0.3, 1)";
const BURST_SQUARES = [
  { left: "30%", top: "60%", dx: -22, dy: -30 },
  { left: "45%", top: "68%", dx: 10, dy: -38 },
  { left: "60%", top: "62%", dx: 26, dy: -22 },
  { left: "36%", top: "80%", dx: -28, dy: -10 },
  { left: "52%", top: "82%", dx: 4, dy: -6 },
  { left: "66%", top: "78%", dx: 30, dy: -16 },
] as const;

function motionAllowed() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function cssEase(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function cssMs(name: string, fallback: number) {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(name),
  );
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function rankIndexFor(xp: number) {
  let index = 0;
  for (let i = 0; i < RANK_THRESHOLDS.length; i += 1) {
    if (xp >= RANK_THRESHOLDS[i]) index = i;
  }
  return index;
}

function RankBurst() {
  const refs = React.useRef<Array<HTMLSpanElement | null>>([]);

  React.useEffect(() => {
    if (!motionAllowed()) return;
    const easing = cssEase("--ease-out", EASE_OUT_FALLBACK);
    refs.current.forEach((node, index) => {
      if (!node || typeof node.animate !== "function") return;
      const square = BURST_SQUARES[index];
      node.animate(
        [
          { transform: `translate(${square.dx}px, ${square.dy}px) scale(0.4)`, opacity: 0 },
          { transform: "translate(0px, 0px) scale(1.15)", opacity: 1, offset: 0.6 },
          { transform: "translate(0px, 0px) scale(1)", opacity: 1, offset: 0.8 },
          { transform: "translate(0px, 0px) scale(0.8)", opacity: 0 },
        ],
        { duration: 640, delay: index * 18, easing, fill: "both" },
      );
    });
  }, []);

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0">
      {BURST_SQUARES.map((square, index) => (
        <span
          key={index}
          style={{ left: square.left, top: square.top }}
          className="absolute h-1 w-1 -translate-x-1/2 -translate-y-1/2"
        >
          <span
            ref={(node) => {
              refs.current[index] = node;
            }}
            className="block h-1 w-1 rounded-[1px] bg-on-accent"
          />
        </span>
      ))}
    </span>
  );
}

export function HunterGate() {
  const [xp, setXp] = React.useState(START_XP);
  const [liveMessage, setLiveMessage] = React.useState("");
  const [gate, setGate] = React.useState<"idle" | "covered" | "open" | "done">("idle");
  const [burst, setBurst] = React.useState<{ step: number; nonce: number } | null>(null);
  const reduced = usePrefersReducedMotion();

  const sectionRef = React.useRef<HTMLElement>(null);
  const resetRef = React.useRef<HTMLButtonElement>(null);
  const xpNumberRef = React.useRef<HTMLSpanElement>(null);
  const letterRefs = React.useRef<Array<HTMLSpanElement | null>>([]);
  const stepRefs = React.useRef<Array<HTMLSpanElement | null>>([]);
  const xpRef = React.useRef(xp);
  const displayedRef = React.useRef(START_XP);
  const rafRef = React.useRef<number | null>(null);
  const gateTimerRef = React.useRef<number | null>(null);
  const gateFrameRef = React.useRef<number | null>(null);
  const prevRankRef = React.useRef(rankIndexFor(START_XP));

  const rankIndex = rankIndexFor(xp);
  const atMax = xp >= MAX_XP;
  xpRef.current = xp;

  const writeXp = React.useCallback((value: number) => {
    displayedRef.current = value;
    if (xpNumberRef.current) xpNumberRef.current.textContent = String(value);
  }, []);

  const animateXp = React.useCallback(
    (from: number, to: number, duration: number) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (!motionAllowed() || from === to || duration <= 0) {
        writeXp(to);
        return;
      }
      writeXp(from);
      const startedAt = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        writeXp(Math.round(from + (to - from) * eased));
        if (progress < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = null;
          writeXp(to);
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [writeXp],
  );

  React.useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (gateTimerRef.current !== null) window.clearTimeout(gateTimerRef.current);
      if (gateFrameRef.current !== null) cancelAnimationFrame(gateFrameRef.current);
    },
    [],
  );

  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!motionAllowed()) {
      setGate("done");
      return;
    }
    let started = false;
    setGate((current) => (current === "idle" ? "covered" : current));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || started) continue;
          started = true;
          observer.disconnect();
          gateFrameRef.current = requestAnimationFrame(() => {
            gateFrameRef.current = null;
            setGate("open");
            const easing = cssEase("--ease-out", EASE_OUT_FALLBACK);
            const riseDuration = cssMs("--dur-3", 400);
            letterRefs.current.forEach((node, index) => {
              if (!node || typeof node.animate !== "function") return;
              node.animate(
                [
                  { transform: "translateY(12px)", opacity: 0 },
                  { transform: "translateY(0px)", opacity: 1 },
                ],
                { duration: riseDuration, delay: index * 60, easing, fill: "backwards" },
              );
            });
            animateXp(0, xpRef.current, cssMs("--dur-4", 700));
          });
          gateTimerRef.current = window.setTimeout(() => {
            gateTimerRef.current = null;
            setGate("done");
          }, cssMs("--dur-4", 700) + 80);
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [animateXp, reduced]);

  React.useEffect(() => {
    if (!reduced) return;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    writeXp(xpRef.current);
    setBurst(null);
  }, [reduced, writeXp]);

  React.useEffect(() => {
    if (rankIndex <= prevRankRef.current) {
      prevRankRef.current = rankIndex;
      return;
    }
    prevRankRef.current = rankIndex;
    if (!motionAllowed()) return;
    const step = stepRefs.current[rankIndex];
    if (!step || typeof step.animate !== "function") return;
    step.animate(
      [
        { transform: "translateY(0px) scale(1)" },
        { transform: "translateY(-6px) scale(1.08)", offset: 0.5 },
        { transform: "translateY(-6px) scale(1)" },
      ],
      { duration: 300, easing: cssEase("--ease-out", EASE_OUT_FALLBACK) },
    );
  }, [rankIndex]);

  React.useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(null), 760);
    return () => window.clearTimeout(timer);
  }, [burst]);

  function logSet() {
    if (xp >= MAX_XP) return;
    const previousRank = rankIndexFor(xp);
    const next = Math.min(MAX_XP, xp + XP_PER_SET);
    const nextRank = rankIndexFor(next);
    setXp(next);
    animateXp(displayedRef.current, next, cssMs("--dur-3", 400));
    if (nextRank > previousRank) {
      setLiveMessage(
        next >= MAX_XP ? "You reached S. Open Lifevels" : `Rank ${RANKS[nextRank]}`,
      );
      if (motionAllowed()) {
        setBurst((current) => ({ step: nextRank, nonce: (current?.nonce ?? 0) + 1 }));
      }
    }
  }

  function reset() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    prevRankRef.current = 0;
    setBurst(null);
    setXp(START_XP);
    writeXp(START_XP);
    setLiveMessage("Rank E");
  }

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
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-hunter-accent"
              />
              Hunter mode
            </p>
            <p className="flex items-center gap-2 text-[12px] leading-none text-text-muted">
              <span className="rounded-sm border border-border px-1.5 py-0.5 text-[11px] leading-none">
                Example
              </span>
              Train, log, level up
            </p>
          </div>

          <p role="status" aria-live="polite" className="sr-only">
            {liveMessage}
          </p>

          <div data-gate={gate} className="relative mt-8">
            <div
              role="img"
              aria-label={`Rank ladder from E to S drawn as ascending outlined steps, current rank ${RANKS[rankIndex]}, achieved steps filled in the accent colour.`}
              className="flex items-end gap-2 sm:gap-3"
            >
              {RANKS.map((rank, index) => {
                const achieved = index <= rankIndex;
                return (
                  <span
                    key={rank}
                    data-rank={rank}
                    data-achieved={achieved ? "true" : "false"}
                    ref={(node) => {
                      stepRefs.current[index] = node;
                    }}
                    style={{
                      transform: achieved ? "translateY(-6px)" : "translateY(0px)",
                      transitionDuration: "var(--dur-2, 240ms)",
                    }}
                    className={`relative flex min-w-0 flex-1 items-start justify-center rounded-md border pt-3 font-marketing text-[20px] font-extrabold leading-none transition-[transform,background-color,border-color,color] duration-[240ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] motion-reduce:transition-none ${
                      RANK_HEIGHTS[index]
                    } ${
                      achieved
                        ? "border-accent bg-accent text-on-accent"
                        : "border-border bg-transparent text-text"
                    }`}
                  >
                    <span
                      ref={(node) => {
                        letterRefs.current[index] = node;
                      }}
                      className="inline-block"
                    >
                      {rank}
                    </span>
                    {burst?.step === index ? <RankBurst key={burst.nonce} /> : null}
                  </span>
                );
              })}
            </div>

            {gate === "covered" || gate === "open" ? (
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 -inset-y-2 z-10">
                <span
                  style={{
                    clipPath: gate === "open" ? "inset(0 100% 0 0)" : "inset(0 50% 0 0)",
                    transitionTimingFunction:
                      "var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1))",
                    transitionDuration: "var(--dur-4, 700ms)",
                  }}
                  className="absolute inset-0 bg-bg-subtle transition-[clip-path] motion-reduce:transition-none"
                >
                  <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border" />
                </span>
                <span
                  style={{
                    clipPath: gate === "open" ? "inset(0 0 0 100%)" : "inset(0 0 0 50%)",
                    transitionTimingFunction:
                      "var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1))",
                    transitionDuration: "var(--dur-4, 700ms)",
                    transitionDelay: gate === "open" ? "60ms" : "0ms",
                  }}
                  className="absolute inset-0 bg-bg-subtle transition-[clip-path] motion-reduce:transition-none"
                >
                  <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border" />
                </span>
              </span>
            ) : null}
          </div>

          <div className="mt-8">
            <div className="flex items-center justify-between text-[12px] text-text-muted">
              <span>Example XP</span>
              <span className="tabular-nums">
                <span ref={xpNumberRef}>{START_XP}</span> / {MAX_XP} XP
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Example XP progress to S rank"
              aria-valuemin={0}
              aria-valuemax={MAX_XP}
              aria-valuenow={xp}
              aria-valuetext={`${xp} of ${MAX_XP} XP, rank ${RANKS[rankIndex]}`}
              className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-bg-muted"
            >
              <div
                style={{
                  transform: `scaleX(${xp / MAX_XP})`,
                  transitionTimingFunction: "var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1))",
                  transitionDuration: "var(--dur-2, 240ms)",
                }}
                className="h-full w-full origin-left rounded-[2px] bg-accent transition-transform duration-[240ms] motion-reduce:transition-none"
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
            {atMax ? (
              <OpenAppCta
                size="lg"
                label="You reached S. Open Lifevels"
                testId="hunter-open-cta"
                className="hunter-payoff h-11 px-4 text-[13px] sm:h-9"
              />
            ) : (
              <button
                type="button"
                onClick={logSet}
                className="inline-flex h-11 items-center rounded-md border border-accent bg-accent-solid px-4 text-[13px] font-medium text-on-accent transition-[background-color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] disabled:cursor-not-allowed disabled:border-border disabled:bg-bg-muted disabled:text-text-muted disabled:active:scale-100 motion-reduce:transition-none sm:h-9"
              >
                Log a set
              </button>
            )}
            <button
              type="button"
              ref={resetRef}
              onClick={reset}
              className="inline-flex h-11 items-center rounded-md px-2 text-[13px] font-medium text-accent-text underline underline-offset-4 transition-[color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none sm:h-9"
            >
              Reset
            </button>
            <span className="text-[12px] leading-relaxed text-text-muted">Each set adds 10 XP</span>
          </div>

          <ul className="mt-8 border-t border-border">
            {XP_ITEMS.map((item) => (
              <li
                key={item}
                className="border-b border-border py-4 text-[16px] leading-snug text-text"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
