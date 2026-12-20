"use client";

import * as React from "react";
import { formatINR } from "@/lib/money";

export const AXIS_TICK = { fill: "var(--text-muted)", fontSize: 11 };

export const CROSSHAIR_CURSOR = {
  stroke: "var(--text-muted)",
  strokeOpacity: 0.35,
  strokeWidth: 1,
};

/** Shared 300ms ease-out enter animation, disabled for prefers-reduced-motion. */
export function useChartMotion() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  if (reduced) return { isAnimationActive: false };
  return {
    isAnimationActive: true,
    animationDuration: 300,
    animationEasing: "ease-out" as const,
  };
}

export const CHART_HEIGHT_CLASS = "h-[180px] md:h-[220px]";

export type TooltipFormat =
  | "number"
  | "decimal"
  | "inr"
  | "inrCompact"
  | "hours"
  | "percent"
  | "xp"
  | "kg"
  | "minutes"
  | "days";

const numberFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const decimalFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

export function formatTooltipValue(
  value: number,
  format: TooltipFormat = "number",
  unit?: string,
): string {
  switch (format) {
    case "inr":
      return formatINR(value);
    case "inrCompact":
      return formatINR(value, { compact: true });
    case "hours":
      return `${decimalFormatter.format(value)} h`;
    case "percent":
      return `${decimalFormatter.format(value)}%`;
    case "kg":
      return `${numberFormatter.format(Math.round(value))} kg`;
    case "minutes":
      return `${numberFormatter.format(Math.round(value))} min`;
    case "days":
      return `${numberFormatter.format(Math.round(value))} ${Math.round(value) === 1 ? "day" : "days"}`;
    case "xp":
      return `${numberFormatter.format(Math.round(value))} XP`;
    case "decimal":
      return `${decimalFormatter.format(value)}${unit ? ` ${unit}` : ""}`;
    default:
      return `${numberFormatter.format(value)}${unit ? ` ${unit}` : ""}`;
  }
}

/** Concise plain-text data summary for screen readers. */
export function summarizePoints(
  points: Array<{ label: string; value?: number | null }>,
  format: TooltipFormat = "number",
  unit?: string,
): string {
  const valid = points.filter(
    (point): point is { label: string; value: number } =>
      typeof point.value === "number" && Number.isFinite(point.value),
  );
  if (valid.length === 0) return "No data.";
  let max = valid[0];
  let min = valid[0];
  for (const point of valid) {
    if (point.value > max.value) max = point;
    if (point.value < min.value) min = point;
  }
  const first = valid[0];
  const last = valid[valid.length - 1];
  const fmt = (value: number) => formatTooltipValue(value, format, unit);
  if (valid.length === 1) return `${first.label}: ${fmt(first.value)}.`;
  return `${valid.length} points, from ${first.label} (${fmt(first.value)}) to ${last.label} (${fmt(last.value)}). Highest: ${max.label} (${fmt(max.value)}). Lowest: ${min.label} (${fmt(min.value)}).`;
}

type TooltipRow = {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
};

export type SeriesTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<TooltipRow>;
  label?: string | number;
  format?: TooltipFormat;
  unit?: string;
  headingKey?: string;
  nameKey?: string;
  valueTransform?: (value: number, row: TooltipRow) => string;
};

/** Shared tooltip matching DESIGN.md: popover surface, 12px, tabular numbers. */
export function SeriesTooltip({
  active,
  payload,
  label,
  format = "number",
  unit,
  headingKey = "full",
  nameKey,
  valueTransform,
}: SeriesTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const first = payload[0];
  const payloadFull = first?.payload?.[headingKey];
  const heading =
    typeof payloadFull === "string" && payloadFull
      ? payloadFull
      : typeof label === "string"
        ? label
        : label != null
          ? String(label)
          : "";

  return (
    <TooltipCard heading={heading}>
      {payload.map((row, index) => {
          const name = nameKey
            ? String(row.payload?.[nameKey] ?? row.name ?? "")
            : String(row.name ?? "");
          const numeric = typeof row.value === "number" ? row.value : Number(row.value);
          const rendered =
            valueTransform && Number.isFinite(numeric)
              ? valueTransform(numeric, row)
              : typeof row.value === "number"
                ? formatTooltipValue(row.value, format, unit)
                : String(row.value ?? "");
          return (
            <TooltipRow key={index} color={row.color} label={name} value={rendered} />
          );
      })}
    </TooltipCard>
  );
}

/** Shared popover shell for every chart tooltip; keeps radius, surface and type identical. */
export function TooltipCard({
  heading,
  children,
}: {
  heading?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-[12px] leading-snug text-popover-foreground shadow-[var(--shadow-popover)]">
      {heading ? <p className="mb-1 font-medium text-text">{heading}</p> : null}
      <div className="space-y-0.5 tabular-nums">{children}</div>
    </div>
  );
}

export function TooltipRow({
  label,
  value,
  color,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  color?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex items-center gap-1.5 text-text-muted">
        {color ? (
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
        ) : null}
        {label}
      </span>
      <span className="text-text">{value}</span>
    </div>
  );
}
