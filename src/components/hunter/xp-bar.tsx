"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export function XPBar({
  value,
  max,
  label,
  valueLabel,
  color = "#F5C451",
  height = 8,
  hideLabels = false,
  className,
}: {
  value: number;
  max: number;
  label?: React.ReactNode;
  valueLabel?: React.ReactNode;
  color?: string;
  height?: number;
  hideLabels?: boolean;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const pct = (clamped / safeMax) * 100;

  return (
    <div className={cn("w-full", className)}>
      {!hideLabels && (label || valueLabel) ? (
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <span className="hunter-mono truncate text-[10.5px] uppercase tracking-[0.12em] text-[#8FA9CC]">
            {label}
          </span>
          <span className="hunter-mono shrink-0 text-[11px] text-[#DCEBFF]">
            {valueLabel ?? `${value.toLocaleString("en-IN")} / ${max.toLocaleString("en-IN")}`}
          </span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-label={typeof label === "string" ? label : "Progress"}
        className="relative w-full overflow-hidden border border-[#3FA9FF]/30 bg-[#05070F]"
        style={{ height }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, transparent 0 11px, rgba(5,7,15,0.85) 11px 13px)",
          }}
          aria-hidden="true"
        />
        <motion.div
          className="relative h-full"
          initial={false}
          animate={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          style={{ backgroundColor: color, boxShadow: `0 0 10px ${color}88` }}
        />
      </div>
    </div>
  );
}
