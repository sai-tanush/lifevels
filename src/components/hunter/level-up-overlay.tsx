"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { Rank } from "@/lib/xp";
import { RankBadge } from "./rank-badge";
import { STAT_KEYS, type StatKey } from "./types";

function useCountUp(target: number, duration: number, enabled: boolean): number {
  const [value, setValue] = React.useState(enabled ? 0 : target);

  React.useEffect(() => {
    if (!enabled) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(1, duration));
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, enabled]);

  return value;
}

function StatCounter({
  stat,
  gain,
  duration,
  animate,
}: {
  stat: StatKey;
  gain: number;
  duration: number;
  animate: boolean;
}) {
  const value = useCountUp(gain, duration, animate);
  return (
    <div className="border border-[#3FA9FF]/25 bg-[#05070F]/70 px-2 py-2.5 text-center">
      <span className="hunter-mono block text-[10px] uppercase tracking-[0.16em] text-[#8FA9CC]">
        {stat}
      </span>
      <span className="hunter-mono mt-1 block text-[20px] font-bold text-[#F5C451]">
        +{value}
      </span>
    </div>
  );
}

function LevelUpContent({
  level,
  rank,
  rankUp,
  statGains,
  durationMs,
  onClose,
}: {
  level: number;
  rank: Rank;
  rankUp: boolean;
  statGains: Partial<Record<StatKey, number>>;
  durationMs: number;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const animate = !reduceMotion;
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  React.useEffect(() => {
    const timer = window.setTimeout(() => closeRef.current(), durationMs + 350);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") closeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [durationMs]);

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#05070F]/90 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Level up. Level ${level}, rank ${rank}.`}
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.22 }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(ellipse 55% 45% at 50% 50%, rgba(245,196,81,0.18), transparent 70%), radial-gradient(ellipse 60% 50% at 50% 100%, rgba(63,169,255,0.14), transparent 75%)",
        }}
      />
      <motion.div
        className="relative w-full max-w-[460px] text-center"
        initial={animate ? { scale: 0.9, y: 12 } : { scale: 1, y: 0 }}
        animate={animate ? { scale: [0.92, 1.04, 1], y: 0 } : { scale: 1, y: 0 }}
        transition={
          animate ? { duration: durationMs / 1000, ease: [0.22, 1, 0.36, 1] } : { duration: 0.12 }
        }
      >
        <p className="hunter-mono text-[11px] uppercase tracking-[0.34em] text-[#3FA9FF]">
          System Notification
        </p>
        <h2
          className={`hunter-display mt-3 text-[clamp(42px,13vw,80px)] leading-[0.95] font-bold text-[#F5C451] ${
            animate ? "hp-levelup-glow" : ""
          }`}
        >
          Level Up
        </h2>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <span className="hunter-mono text-[15px] text-[#DCEBFF]">
            LEVEL {level}
          </span>
          <RankBadge rank={rank} size="md" />
        </div>
        {rankUp ? (
          <p className="hunter-mono mt-2 text-[11px] uppercase tracking-[0.22em] text-[#F5C451]">
            Rank Up
          </p>
        ) : null}

        <div className="mx-auto mt-6 grid w-full max-w-[380px] grid-cols-4 gap-2">
          {STAT_KEYS.map((stat) => (
            <StatCounter
              key={stat}
              stat={stat}
              gain={Math.max(0, statGains[stat] ?? 0)}
              duration={durationMs}
              animate={animate}
            />
          ))}
        </div>

        <p className="hunter-mono mt-6 text-[10px] uppercase tracking-[0.16em] text-[#8FA9CC]/75">
          Tap to continue
        </p>
      </motion.div>
    </motion.div>
  );
}

export function LevelUpOverlay({
  open,
  level,
  rank,
  rankUp = false,
  statGains = {},
  durationMs = 1500,
  onClose,
}: {
  open: boolean;
  level: number;
  rank: Rank;
  rankUp?: boolean;
  statGains?: Partial<Record<StatKey, number>>;
  durationMs?: number;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {open ? (
        <LevelUpContent
          key={`${level}-${rank}`}
          level={level}
          rank={rank}
          rankUp={rankUp}
          statGains={statGains}
          durationMs={durationMs}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}
