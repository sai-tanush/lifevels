import * as React from "react";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Goal, GoalLevel } from "@/server/db/schema";
import type { GoalProgress, ProgressPoint } from "@/server/services/goals";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
}

/** Plain-language period phrase for formulas: "in 2027", "in Q1 2027", "in January 2027". */
export function goalPeriodPhrase(level: GoalLevel, periodStart: string): string {
  const year = periodStart.slice(0, 4);
  const month = Number(periodStart.slice(5, 7));
  switch (level) {
    case "year":
      return `in ${year}`;
    case "quarter":
      return `in Q${Math.floor((month - 1) / 3) + 1} ${year}`;
    case "month":
      return `in ${MONTH_NAMES[month - 1] ?? ""} ${year}`.replace(/\s+/g, " ").trim();
    case "week": {
      const day = Number(periodStart.slice(8, 10));
      return `in the week of ${day} ${SHORT_MONTH_NAMES[month - 1] ?? ""} ${year}`;
    }
  }
}

/** "Progress = gym sessions in 2027 ÷ 200". */
export function metricFormula({
  level,
  periodStart,
  target,
  preview,
  money = false,
}: {
  level: GoalLevel;
  periodStart: string;
  target: number | null;
  preview: string;
  money?: boolean;
}): string {
  const period = goalPeriodPhrase(level, periodStart);
  if (target === null || !Number.isFinite(target)) {
    return `Progress = ${preview} ${period} ÷ your target`;
  }
  const targetText = money ? formatINR(Math.round(target * 100)) : formatNumber(target);
  return `Progress = ${preview} ${period} ÷ ${targetText}`;
}

export function formatMetricNumber(goal: Goal, value: number): string {
  if (goal.metricSource?.startsWith("finance.")) {
    return formatINR(Math.round(value * 100));
  }
  if (goal.unit) return `${formatNumber(value)} ${goal.unit}`;
  return formatNumber(value);
}

export function progressValueLabel(goal: Goal, progress: GoalProgress): string {
  if (progress.source === "metric" && progress.target) {
    return `${formatMetricNumber(goal, progress.value ?? 0)} / ${formatMetricNumber(
      goal,
      progress.target,
    )}`;
  }
  return `${progress.pct}%`;
}

export function progressSourceLabel(source: GoalProgress["source"]): string {
  if (source === "metric") return "Metric";
  if (source === "rollup") return "Roll-up";
  return "Manual";
}

export function GoalProgressBar({
  goal,
  progress,
  color,
  showValue = true,
  className,
}: {
  goal: Goal;
  progress: GoalProgress;
  color?: string;
  showValue?: boolean;
  className?: string;
}) {
  return (
    <ProgressBar
      value={progress.pct}
      max={100}
      hideLabel={!showValue}
      label={goal.title}
      valueLabel={progressValueLabel(goal, progress)}
      color={color}
      className={className}
    />
  );
}

export function Sparkline({
  points,
  color = "var(--accent)",
  height = 64,
  className,
}: {
  points: ProgressPoint[];
  color?: string;
  height?: number;
  className?: string;
}) {
  const width = 320;
  if (points.length < 2) {
    return (
      <div
        className={cn(
          "flex h-16 items-center text-[12px] text-text-muted",
          className,
        )}
      >
        History builds as days pass — check back tomorrow.
      </div>
    );
  }

  const stepX = width / (points.length - 1);
  const usableHeight = height - 8;
  const coords = points.map((point, index) => {
    const pct = Math.max(0, Math.min(100, point.pct));
    return {
      x: index * stepX,
      y: height - 4 - (pct / 100) * usableHeight,
    };
  });
  const line = coords
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const last = coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("h-16 w-full", className)}
      role="img"
      aria-label="Goal progress over time"
    >
      <path d={area} fill={color} fillOpacity={0.08} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last.x} cy={last.y} r={2.5} fill={color} />
    </svg>
  );
}
