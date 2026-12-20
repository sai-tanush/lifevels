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
  const active = gain > 0;
  return (
    <div
      className="border bg-[#05070F]/75 px-1.5 py-2.5 text-center"
      style={{
        borderColor: active ? "rgba(245,196,81,0.35)" : "rgba(63,169,255,0.22)",
        boxShadow: active ? "inset 0 0 16px rgba(245,196,81,0.08)" : undefined,
      }}
    >
      <span className="hunter-mono block text-[9.5px] tracking-[0.16em] text-[#8FA9CC] uppercase">
        {stat}
      </span>
      <span
        className="hunter-mono mt-1 block text-[20px] font-bold"
        style={{
          color: active ? "#F5C451" : "#8FA9CC",
          textShadow: active ? "0 0 12px rgba(245,196,81,0.45)" : undefined,
        }}
      >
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
  preview = false,
  onClose,
}: {
  level: number;
  rank: Rank;
  rankUp: boolean;
  statGains: Partial<Record<StatKey, number>>;
  durationMs: number;
  preview?: boolean;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const animate = !reduceMotion;
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  React.useEffect(() => {
    const timer = preview ? null : window.setTimeout(() => closeRef.current(), durationMs + 1100);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") closeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [durationMs, preview]);

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden bg-[#05070F]/92 px-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Level up. Level ${level}, rank ${rank}. You have leveled up.`}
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
            "radial-gradient(ellipse 58% 46% at 50% 50%, rgba(245,196,81,0.2), transparent 70%), radial-gradient(ellipse 70% 55% at 50% 104%, rgba(63,169,255,0.16), transparent 74%)",
        }}
      />
      <div className="levelup-burst" aria-hidden="true" />
      <div className="levelup-ring" aria-hidden="true" />

      <motion.div
        className="relative w-full max-w-[480px] text-center"
        initial={animate ? { scale: 0.9, y: 14 } : { scale: 1, y: 0 }}
        animate={animate ? { scale: [0.92, 1.04, 1], y: 0 } : { scale: 1, y: 0 }}
        transition={
          animate
            ? { duration: Math.min(1.1, durationMs / 1000), ease: [0.22, 1, 0.36, 1] }
            : { duration: 0.12 }
        }
      >
        <motion.p
          className="hunter-mono text-[10px] tracking-[0.34em] text-[#7CC7FF] uppercase"
          initial={animate ? { opacity: 0, y: -8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
        >
          System Notification
        </motion.p>

        <h2
          className={`hunter-display mt-2 text-[clamp(40px,12vw,76px)] leading-[0.95] font-bold tracking-[0.14em] text-[#F5C451] ${
            animate ? "hp-levelup-glow" : "drop-shadow-[0_0_22px_rgba(245,196,81,0.5)]"
          }`}
        >
          Level Up!
        </h2>

        <motion.p
          className="sys-msg mt-2 text-[13px]"
          data-tone="gold"
          initial={animate ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, delay: animate ? 0.28 : 0 }}
        >
          [You have leveled up.]
        </motion.p>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <span className="hunter-orbital text-[15px] font-bold text-[#FFF4D6] drop-shadow-[0_0_12px_rgba(245,196,81,0.45)]">
            LEVEL {level}
          </span>
          <RankBadge rank={rank} size="md" />
        </div>
        {rankUp ? (
          <p className="hunter-mono mt-2 text-[11px] tracking-[0.24em] text-[#F5C451] uppercase drop-shadow-[0_0_10px_rgba(245,196,81,0.5)]">
            ◆ Rank Up ◆
          </p>
        ) : null}

        <div className="mx-auto mt-6 grid w-full max-w-[400px] grid-cols-4 gap-2">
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

        <p className="hunter-mono mt-6 text-[9.5px] tracking-[0.16em] text-[#8FA9CC] uppercase">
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
  preview = false,
  onClose,
}: {
  open: boolean;
  level: number;
  rank: Rank;
  rankUp?: boolean;
  statGains?: Partial<Record<StatKey, number>>;
  durationMs?: number;
  preview?: boolean;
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
          preview={preview}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}
