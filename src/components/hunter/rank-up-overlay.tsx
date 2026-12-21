"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { Rank } from "@/lib/xp";
import { RANK_COLORS, RANK_TITLES } from "@/server/gamification/curve";
import { RankBadge } from "./rank-badge";

function RankUpContent({
  rank,
  previousRank,
  level,
  durationMs,
  preview,
  onClose,
}: {
  rank: Rank;
  previousRank?: Rank;
  level?: number;
  durationMs: number;
  preview?: boolean;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const animate = !reduceMotion;
  const color = RANK_COLORS[rank];
  const title = RANK_TITLES[rank];
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") closeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    let timer: number | null = null;
    if (!preview) {
      timer = window.setTimeout(() => closeRef.current(), durationMs + 1600);
    }
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [durationMs, preview]);

  return (
    <motion.div
      className="fixed inset-0 z-[92] flex items-center justify-center overflow-hidden bg-[#05070F]/95 px-4 hunter-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Rank up. Rank ${rank}, ${title}.`}
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.24 }}
      style={{ ["--rank-color" as string]: color }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          background: `radial-gradient(ellipse 62% 50% at 50% 48%, color-mix(in srgb, ${color} 30%, transparent), transparent 72%), radial-gradient(ellipse 70% 55% at 50% 104%, rgba(63,169,255,0.14), transparent 74%)`,
        }}
      />
      <div className="rankup-burst" aria-hidden="true" />
      <div className="rankup-ring" aria-hidden="true" />
      <div className="rankup-ring rankup-ring-delay" aria-hidden="true" />

      <motion.div
        className="relative w-full max-w-[540px] text-center"
        initial={animate ? { scale: 0.88, y: 18 } : { scale: 1, y: 0 }}
        animate={animate ? { scale: [0.9, 1.05, 1], y: 0 } : { scale: 1, y: 0 }}
        transition={
          animate
            ? { duration: Math.min(1.25, durationMs / 1000), ease: [0.22, 1, 0.36, 1] }
            : { duration: 0.12 }
        }
      >
        <motion.p
          className="hunter-mono text-[10px] tracking-[0.34em] uppercase"
          style={{ color }}
          initial={animate ? { opacity: 0, y: -8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
        >
          System Notification
        </motion.p>

        <h2
          className={`hunter-display rankup-title mt-2 leading-[0.92] font-bold tracking-[0.14em] ${
            animate ? "rankup-title-glow" : ""
          }`}
          style={{ color }}
        >
          Rank Up!
        </h2>

        <motion.p
          className="sys-msg mt-2.5 text-[13px]"
          data-tone="gold"
          initial={animate ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: animate ? 0.34 : 0 }}
        >
          [Your rank has risen.]
        </motion.p>

        <div className="rankup-forge mt-7 flex items-center justify-center gap-4 sm:gap-6">
          {previousRank ? (
            <span className="rankup-prev">
              <RankBadge rank={previousRank} size="md" />
            </span>
          ) : null}
          {previousRank ? (
            <span className="rankup-arrow" aria-hidden="true">
              →
            </span>
          ) : null}
          <span className="rankup-chip-wrap">
            <span className="rankup-flash" aria-hidden="true" />
            <RankBadge rank={rank} size="lg" />
          </span>
        </div>

        <motion.div
          initial={animate ? { opacity: 0, y: 10 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: animate ? 0.7 : 0 }}
        >
          <p
            className="hunter-display mt-6 text-[17px] font-bold tracking-[0.2em] uppercase sm:text-[20px]"
            style={{ color, textShadow: `0 0 18px color-mix(in srgb, ${color} 55%, transparent)` }}
          >
            Rank {rank} · {title}
          </p>
          {level ? (
            <p className="hunter-mono mt-1.5 text-[11px] tracking-[0.2em] text-[#DCEBFF] uppercase">
              Level {level}
            </p>
          ) : null}
          <p className="hunter-mono mt-1.5 text-[10.5px] text-[#8FA9CC]">
            [New title unlocked. Equip it in the Status window.]
          </p>
        </motion.div>

        <p className="hunter-mono mt-7 text-[9.5px] tracking-[0.16em] text-[#8FA9CC] uppercase">
          Tap to continue
        </p>
      </motion.div>
    </motion.div>
  );
}

export function RankUpOverlay({
  open,
  rank,
  previousRank,
  level,
  durationMs = 2400,
  preview = false,
  onClose,
}: {
  open: boolean;
  rank: Rank;
  previousRank?: Rank;
  level?: number;
  durationMs?: number;
  preview?: boolean;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {open ? (
        <RankUpContent
          key={`rank-${rank}-${previousRank ?? "none"}`}
          rank={rank}
          previousRank={previousRank}
          level={level}
          durationMs={durationMs}
          preview={preview}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}
