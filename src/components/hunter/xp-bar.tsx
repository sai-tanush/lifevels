"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { CountUp } from "./count-up";

export function XPBar({
  value,
  max,
  label,
  valueLabel,
  color = "#F5C451",
  height = 8,
  hideLabels = false,
  tooltip,
  className,
}: {
  value: number;
  max: number;
  label?: React.ReactNode;
  valueLabel?: React.ReactNode;
  color?: string;
  height?: number;
  hideLabels?: boolean;
  tooltip?: string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const pct = (clamped / safeMax) * 100;
  const isHex = /^#[0-9a-fA-F]{6}$/.test(color);

  return (
    <div
      className={cn("w-full", tooltip && "hp-xp-tip", className)}
      data-tip={tooltip}
      tabIndex={tooltip ? 0 : undefined}
    >
      {!hideLabels && (label || valueLabel) ? (
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span className="hunter-mono truncate text-[10.5px] tracking-[0.14em] text-[#8FA9CC] uppercase">
            {label}
          </span>
          <span className="hunter-mono shrink-0 text-[11px] text-[#DCEBFF]">
            {valueLabel ?? (
              <>
                <CountUp value={value} /> / {max.toLocaleString("en-IN")}
              </>
            )}
          </span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-label={typeof label === "string" ? label : tooltip ?? "Progress"}
        className="relative w-full overflow-hidden border bg-[#05070f]"
        style={{
          height,
          borderColor: isHex ? `${color}55` : "rgba(63,169,255,0.32)",
          boxShadow: `inset 0 0 8px rgba(0,0,0,0.55)${
            isHex ? `, 0 0 8px ${color}22` : ""
          }`,
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 z-[1] opacity-40"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, transparent 0 11px, rgba(5,7,15,0.85) 11px 13px)",
          }}
          aria-hidden="true"
        />
        <motion.div
          className="relative z-0 h-full"
          initial={false}
          animate={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: color,
            boxShadow: `0 0 12px ${color}90, inset 0 0 6px rgba(255,255,255,0.3)`,
          }}
        />
      </div>
    </div>
  );
}
