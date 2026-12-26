"use client";

import * as React from "react";
import Image from "next/image";

type ModuleEntry = {
  number: string;
  title: string;
  body: string;
  image: {
    src: string;
    alt: string;
    caption: string;
    width: number;
    height: number;
  };
};

const MODULES: ModuleEntry[] = [
  {
    number: "01",
    title: "Planner modules",
    body: "Goals with weekly targets, tasks with priorities, a calendar with Google events, a daily page with your top three, habits, hobbies, learning, body measurements, reviews and a journal.",
    image: {
      src: "/landing/dashboard-light.png",
      alt: "Lifevels dashboard in light mode showing today's tasks, habits, gym level, monthly savings and year progress.",
      caption: "Dashboard: today's plan, habits, gym level and year progress.",
      width: 1280,
      height: 720,
    },
  },
  {
    number: "02",
    title: "Hunter gym log",
    body: "Log workouts, sets and personal records, earn XP, finish daily quests and climb from E to S rank. Gym screens switch to the blue Hunter System; the rest of Lifevels stays quiet.",
    image: {
      src: "/landing/gym-dark.png",
      alt: "Hunter System gym screen in dark mode with rank ladder, daily quests and workout log.",
      caption: "Hunter System: workouts, quests, sets and XP in the dark gym theme.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "03",
    title: "Money in ₹",
    body: "Accounts, transactions, budgets, savings goals and investments with Indian grouping (₹1,25,000). Import bank statement PDFs or CSVs and CAMS or KFintech CAS files after a preview; re-imports flag duplicates.",
    image: {
      src: "/landing/finance-light.png",
      alt: "Lifevels Finance screen with accounts, budgets, spending and savings in Indian rupees.",
      caption: "Finance: accounts, budgets, spending and savings in Indian rupees.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "04",
    title: "Integrations",
    body: "Sync Google Calendar events and Strava activities: runs, rides and walks become workouts with XP. Optional Gmail bank alerts arrive as transactions for you to confirm or reject.",
    image: {
      src: "/landing/integrations-light.png",
      alt: "Lifevels Integrations settings with Google Calendar, Gmail alerts and Strava connections.",
      caption: "Integrations: Calendar, Gmail alerts and Strava stay off until you connect them.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "05",
    title: "AI agent, on your terms",
    body: "Ask Lifevels to read your day, add tasks, log habits, append journal entries, record expenses or log workouts. Every change waits for Confirm, Edit or Reject, money actions always ask, and auto-apply is opt-in per simple non-money tool. Voice input transcribes on-device in English, Hindi and Hinglish.",
    image: {
      src: "/landing/agent-light.png",
      alt: "Lifevels agent settings showing the model setup and confirmation controls.",
      caption: "Ask Lifevels: every change waits for Confirm, Edit or Reject.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "06",
    title: "Installable PWA",
    body: "Add Lifevels to your laptop or phone home screen. An offline page covers dropped connections, and push reminders cover the morning quest, habits, the evening journal and an optional check-in.",
    image: {
      src: "/landing/mobile-light.png",
      alt: "Lifevels dashboard on a phone showing the bottom tab bar and compact daily view.",
      caption: "Installed on a phone: the same daily loop with bottom tabs.",
      width: 390,
      height: 844,
    },
  },
];

const AUTOPLAY_MS = 5000;
const SWAP_MS = 400;
const EASE_OUT_FALLBACK = "cubic-bezier(0.16, 1, 0.3, 1)";
const EASE_IN_OUT_FALLBACK = "cubic-bezier(0.65, 0, 0.35, 1)";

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

function motionAllowed() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

export function ModuleIndex() {
  const [view, setView] = React.useState<{ active: number; previous: number | null }>({
    active: 0,
    previous: null,
  });
  const [paused, setPaused] = React.useState(false);
  const [visible, setVisible] = React.useState(true);
  const reduced = usePrefersReducedMotion();

  const sectionRef = React.useRef<HTMLElement>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const swapRef = React.useRef<HTMLDivElement>(null);
  const tallImgRef = React.useRef<HTMLImageElement>(null);
  const rowRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const progressRef = React.useRef<Animation | null>(null);
  const panRef = React.useRef<Animation | null>(null);
  const lastActiveRef = React.useRef(view.active);
  const pausedRef = React.useRef(paused);
  const visibleRef = React.useRef(visible);

  pausedRef.current = paused;
  visibleRef.current = visible;

  const current = MODULES[view.active];
  const previous = view.previous !== null ? MODULES[view.previous] : null;
  const isTall = current.image.height > current.image.width * 1.2;

  const select = React.useCallback((index: number) => {
    setView((currentView) =>
      currentView.active === index
        ? currentView
        : { active: index, previous: currentView.active },
    );
  }, []);

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      next = (index + 1) % MODULES.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      next = (index - 1 + MODULES.length) % MODULES.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = MODULES.length - 1;
    }
    if (next === null) return;
    event.preventDefault();
    select(next);
    rowRefs.current[next]?.focus();
  }

  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setVisible(entry.isIntersecting);
      },
      { threshold: 0.15 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    const previousActive = lastActiveRef.current;
    if (previousActive === view.active) return;
    lastActiveRef.current = view.active;
    if (!motionAllowed()) {
      setView((currentView) =>
        currentView.previous === null ? currentView : { ...currentView, previous: null },
      );
      return;
    }
    const node = swapRef.current;
    if (!node || typeof node.animate !== "function") return;
    const swapDuration = cssMs("--dur-3", SWAP_MS);
    const wipe = node.animate(
      [
        { clipPath: "inset(0 100% 0 0)", transform: "scale(1.02)" },
        { clipPath: "inset(0 0 0 0)", transform: "scale(1)" },
      ],
      { duration: swapDuration, easing: cssEase("--ease-out", EASE_OUT_FALLBACK) },
    );
    const timer = window.setTimeout(() => {
      setView((currentView) =>
        currentView.active === view.active ? { ...currentView, previous: null } : currentView,
      );
    }, swapDuration + 20);
    return () => {
      wipe.cancel();
      window.clearTimeout(timer);
    };
  }, [view.active]);

  React.useEffect(() => {
    if (reduced || !motionAllowed()) return;
    const row = rowRefs.current[view.active];
    const bar = row?.querySelector<HTMLElement>("[data-progress]");
    if (!bar || typeof bar.animate !== "function") return;
    const progress = bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration: AUTOPLAY_MS,
      easing: "linear",
      fill: "forwards",
    });
    progressRef.current = progress;
    if (pausedRef.current || !visibleRef.current) progress.pause();
    progress.onfinish = () => {
      progressRef.current = null;
      setView((currentView) => ({
        active: (currentView.active + 1) % MODULES.length,
        previous: currentView.active,
      }));
    };
    return () => {
      progress.onfinish = null;
      progress.cancel();
      if (progressRef.current === progress) progressRef.current = null;
    };
  }, [view.active, reduced]);

  React.useEffect(() => {
    if (reduced || !motionAllowed()) return;
    const frame = frameRef.current;
    const img = tallImgRef.current;
    if (!frame || !img || typeof img.animate !== "function") return;
    let pan: Animation | null = null;
    let disposed = false;
    const start = () => {
      if (disposed) return;
      const distance = img.offsetHeight - frame.clientHeight;
      pan?.cancel();
      pan = null;
      panRef.current = null;
      if (distance <= 4) return;
      pan = img.animate(
        [{ transform: "translateY(0)" }, { transform: `translateY(-${distance}px)` }],
        {
          duration: Math.max(7000, Math.round(distance * 12)),
          direction: "alternate",
          iterations: Infinity,
          easing: cssEase("--ease-in-out", EASE_IN_OUT_FALLBACK),
        },
      );
      panRef.current = pan;
      if (pausedRef.current || !visibleRef.current) pan.pause();
    };
    start();
    if (!img.complete) img.addEventListener("load", start);
    const resize = new ResizeObserver(start);
    resize.observe(frame);
    return () => {
      disposed = true;
      img.removeEventListener("load", start);
      resize.disconnect();
      pan?.cancel();
      if (panRef.current === pan) panRef.current = null;
    };
  }, [view.active, reduced]);

  React.useEffect(() => {
    const shouldPause = paused || !visible;
    for (const animation of [progressRef.current, panRef.current]) {
      if (!animation) continue;
      if (shouldPause) {
        if (animation.playState === "running") animation.pause();
      } else if (animation.playState === "paused") {
        animation.play();
      }
    }
  }, [paused, visible, view.active, reduced]);

  return (
    <section
      ref={sectionRef}
      id="features"
      aria-labelledby="features-title"
      className="border-t border-border bg-bg py-16 lg:py-24"
    >
      <div className="mx-auto w-full max-w-[1280px] px-5 sm:px-8 lg:px-10">
        <h2
          id="features-title"
          className="min-w-0 max-w-[16ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
        >
          Six modules, one quiet place.
        </h2>
        <p className="mt-5 max-w-[50ch] text-pretty text-[16px] leading-relaxed text-text-muted">
          Most of Lifevels is a calm Notion-style planner. Inside the gym module it turns into a
          blue Hunter System.
        </p>
        <p
          id="modules-hint"
          className="mt-3 max-w-[54ch] text-[12px] leading-relaxed text-text-muted"
        >
          {reduced
            ? "Use the arrow keys to move between rows."
            : "Advances every 5 seconds; hover, focus or scroll away to pause. Arrow keys move between rows."}
        </p>
      </div>

      <div
        id="screenshots"
        className="mx-auto mt-10 w-full max-w-[1280px] scroll-mt-24 px-5 sm:px-8 lg:mt-14 lg:px-10"
      >
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-16">
          <ul
            aria-label="Lifevels modules"
            className="min-w-0"
            onPointerEnter={() => setPaused(true)}
            onPointerLeave={() => setPaused(false)}
            onFocusCapture={() => setPaused(true)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setPaused(false);
              }
            }}
          >
            {MODULES.map((module, index) => {
              const selected = view.active === index;
              return (
                <li key={module.number} className="border-b border-border last:border-b-0">
                  <button
                    ref={(node) => {
                      rowRefs.current[index] = node;
                    }}
                    type="button"
                    aria-pressed={selected}
                    aria-describedby="modules-hint"
                    onMouseEnter={() => select(index)}
                    onFocus={() => select(index)}
                    onClick={() => select(index)}
                    onKeyDown={(event) => handleKeyDown(event, index)}
                    className="relative grid w-full grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 px-4 py-5 text-left transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent sm:gap-x-6 sm:py-6"
                  >
                    {selected ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-0.5 bg-accent"
                      />
                    ) : null}
                    <span
                      className={`text-[12px] tabular-nums leading-7 ${
                        selected ? "text-accent-text" : "text-text-muted"
                      }`}
                    >
                      {module.number}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block font-marketing text-[24px] font-semibold leading-snug tracking-[-0.02em] transition-colors duration-150 ease-out ${
                          selected ? "text-text" : "text-text-muted"
                        }`}
                      >
                        {module.title}
                      </span>
                      <span className="mt-2 block text-pretty text-[16px] leading-relaxed text-text-muted">
                        {module.body}
                      </span>
                    </span>
                    {selected ? (
                      <span
                        aria-hidden="true"
                        data-progress=""
                        style={{ transform: "scaleX(0)" }}
                        className="pointer-events-none absolute inset-x-4 bottom-0 h-0.5 origin-left bg-accent"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>

          <div
            data-testid="module-preview"
            className="sticky top-16 z-10 order-first min-w-0 bg-bg py-3 lg:top-24 lg:order-none lg:bg-transparent lg:py-0"
          >
            <figure>
              <div
                ref={frameRef}
                className="relative aspect-[16/10] overflow-hidden rounded-lg border border-border bg-bg-subtle"
              >
                {previous ? (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-contain bg-center bg-no-repeat"
                    style={{ backgroundImage: `url(${previous.image.src})` }}
                  />
                ) : null}
                <div ref={swapRef} data-swap="" className="absolute inset-0">
                  <Image
                    key={current.image.src}
                    ref={isTall ? tallImgRef : undefined}
                    src={current.image.src}
                    alt={current.image.alt}
                    width={current.image.width}
                    height={current.image.height}
                    unoptimized
                    sizes="(min-width: 1024px) 580px, 100vw"
                    className={
                      isTall
                        ? "absolute inset-x-0 top-0 h-auto w-full motion-reduce:static motion-reduce:h-full motion-reduce:object-contain"
                        : "h-full w-full object-contain"
                    }
                  />
                </div>
              </div>
              <figcaption className="mt-3 min-h-[2.5rem] max-w-[52ch] text-[12px] leading-relaxed text-text-muted">
                {current.image.caption}
              </figcaption>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}
