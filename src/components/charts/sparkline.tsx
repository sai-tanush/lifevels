import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Compact line sparkline used inside StatTile. No axes, no labels; fills the
 * available width and keeps a 32px height.
 */
export function Sparkline({
  values,
  color = "var(--accent)",
  area = false,
  className,
}: {
  values: number[];
  color?: string;
  /** Add a faint area fill beneath the line. */
  area?: boolean;
  className?: string;
}) {
  const clean = values.filter((value) => Number.isFinite(value));
  const width = 120;
  const height = 32;
  const padX = 1.5;
  const padY = 4;

  if (clean.length === 0 || clean.every((value) => value === 0)) {
    return (
      <div
        className={cn("h-full w-full", className)}
        aria-hidden="true"
      />
    );
  }

  const points = clean.length === 1 ? [clean[0], clean[0]] : clean;
  const min = Math.min(0, ...points);
  const rawMax = Math.max(...points);
  const flat = rawMax === min;
  const max = flat ? min + 1 : rawMax;
  const span = max - min || 1;
  const stepX = (width - padX * 2) / (points.length - 1);
  const coords = points.map((value, index) => {
    const x = padX + index * stepX;
    const y = height - padY - ((value - min) / span) * (height - padY * 2);
    return [x, y] as const;
  });
  const d = coords
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");

  const baselineY = height - padY - ((0 - min) / span) * (height - padY * 2);
  const lastX = coords[coords.length - 1][0];
  const areaPath = `${d} L${lastX.toFixed(2)},${baselineY.toFixed(2)} L${coords[0][0].toFixed(2)},${baselineY.toFixed(2)} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("h-full w-full overflow-visible", className)}
      aria-hidden="true"
    >
      {area && !flat ? (
        <path
          d={areaPath}
          fill={color}
          fillOpacity={0.1}
          stroke="none"
        />
      ) : null}
      {min < 0 ? (
        <line
          x1={0}
          x2={width}
          y1={height - padY - ((0 - min) / span) * (height - padY * 2)}
          y2={height - padY - ((0 - min) / span) * (height - padY * 2)}
          stroke="var(--border)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      <path
        d={d}
        fill="none"
        stroke={flat ? "var(--text-muted)" : color}
        strokeOpacity={flat ? 0.5 : 1}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
