"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AXIS_TICK,
  CHART_HEIGHT_CLASS,
  CROSSHAIR_CURSOR,
  SeriesTooltip,
  summarizePoints,
  useChartMotion,
  type TooltipFormat,
} from "./chart-primitives";
import { cn } from "@/lib/utils";
import { axisFormatter } from "./line-trend-chart";
import type { StackedPoint } from "./bar-chart";

export function StackedAreaChart({
  data,
  series,
  format = "hours",
  height,
  ariaLabel,
  summary,
}: {
  data: StackedPoint[];
  series: { key: string; name: string; color: string }[];
  format?: TooltipFormat;
  height?: number;
  ariaLabel?: string;
  summary?: string;
}) {
  const motion = useChartMotion();
  const defaultSummary = series
    .map((entry) => {
      const points = data.map((point) => ({
        label: point.full ?? point.label,
        value: typeof point[entry.key] === "number" ? (point[entry.key] as number) : null,
      }));
      return `${entry.name}: ${summarizePoints(points, format)}`;
    })
    .join(" ");
  return (
    <div className="min-w-0">
    <div
      role="img"
      aria-label={
        ariaLabel ?? `Stacked area chart of ${series.map((entry) => entry.name).join(", ")}`
      }
      className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
      style={height ? { height } : undefined}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={44}
            tickCount={4}
            tickFormatter={(value: number) => axisFormatter(format)(Number(value))}
          />
          <Tooltip cursor={CROSSHAIR_CURSOR} content={<SeriesTooltip format={format} />} />
          {series.map((entry) => (
            <Area
              key={entry.key}
              type="monotone"
              dataKey={entry.key}
              name={entry.name}
              stackId="fields"
              stroke={entry.color}
              strokeWidth={1.5}
              fill={entry.color}
              fillOpacity={0.16}
              {...motion}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
    <p className="sr-only">{summary ?? defaultSummary}</p>
    </div>
  );
}
