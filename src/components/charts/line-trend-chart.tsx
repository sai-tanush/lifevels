"use client";

import * as React from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatINR } from "@/lib/money";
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

export type TrendPoint = { label: string; full?: string } & Record<
  string,
  string | number | null | undefined
>;

export type TrendSeries = {
  key: string;
  name: string;
  color: string;
  dashed?: boolean;
  /** Override the default 1.75px stroke. */
  strokeWidth?: number;
  /** Force or suppress point markers for this series. */
  dot?: boolean;
};

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

export function axisFormatter(format: TooltipFormat): (value: number) => string {
  switch (format) {
    case "inr":
    case "inrCompact":
      return (value) => formatINR(value, { compact: true });
    case "percent":
      return (value) =>
        `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value)}%`;
    case "hours":
      return (value) =>
        `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value)}h`;
    case "kg":
      return (value) => `${compactNumber(value)}`;
    case "minutes":
      return (value) => compactNumber(value);
    default:
      return (value) => compactNumber(value);
  }
}

export function LineTrendChart({
  data,
  series,
  format = "decimal",
  unit,
  yDomain,
  yTicks,
  referenceLine,
  connectNulls = false,
  showDots,
  height,
  ariaLabel,
  summary,
}: {
  data: TrendPoint[];
  series: TrendSeries[];
  format?: TooltipFormat;
  unit?: string;
  yDomain?: [number | "auto", number | "auto"];
  yTicks?: number[];
  height?: number;
  referenceLine?: { y: number; label?: string };
  connectNulls?: boolean;
  showDots?: boolean;
  ariaLabel?: string;
  summary?: string;
}) {
  const showDot = showDots ?? data.length <= 10;
  const motion = useChartMotion();
  const defaultLabel =
    series.length === 1
      ? `${series[0].name} trend chart`
      : `Line chart comparing ${series.map((entry) => entry.name).join(" and ")}`;
  const defaultSummary =
    series
      .map((entry) => {
        const points = data.map((point) => ({
          label: point.full && typeof point.full === "string" ? point.full : point.label,
          value:
            typeof point[entry.key] === "number" ? (point[entry.key] as number) : null,
        }));
        return `${entry.name}: ${summarizePoints(points, format, unit)}`;
      })
      .join(" ") +
    (referenceLine
      ? ` Reference line: ${referenceLine.label ?? String(referenceLine.y)}.`
      : "");
  return (
    <div className="min-w-0">
    <div
      role="img"
      aria-label={ariaLabel ?? defaultLabel}
      className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
      style={height ? { height } : undefined}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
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
            width={48}
            tickCount={4}
            domain={yDomain}
            ticks={yTicks}
            allowDecimals={format !== "number"}
            tickFormatter={(value: number) => axisFormatter(format)(Number(value))}
          />
          <Tooltip
            cursor={CROSSHAIR_CURSOR}
            content={<SeriesTooltip format={format} unit={unit} />}
          />
          {referenceLine ? (
            <ReferenceLine
              y={referenceLine.y}
              stroke="var(--text-muted)"
              strokeDasharray="3 3"
              ifOverflow="extendDomain"
              label={
                referenceLine.label
                  ? {
                      value: referenceLine.label,
                      position: "insideTopRight",
                      fill: "var(--text-muted)",
                      fontSize: 11,
                    }
                  : undefined
              }
            />
          ) : null}
          {series.map((entry) => {
            const dot = entry.dot ?? showDot;
            return (
              <Line
                key={entry.key}
                type="monotone"
                dataKey={entry.key}
                name={entry.name}
                stroke={entry.color}
                strokeWidth={entry.strokeWidth ?? 1.75}
                strokeDasharray={entry.dashed ? "4 3" : undefined}
                dot={dot ? { r: 2.25, strokeWidth: 0, fill: entry.color } : false}
                activeDot={{ r: 4, strokeWidth: 0, fill: entry.color }}
                connectNulls={connectNulls}
                {...motion}
              />
            );
          })}
        </LineChart>
      </ResponsiveContainer>
    </div>
    <p className="sr-only">{summary ?? defaultSummary}</p>
    </div>
  );
}
