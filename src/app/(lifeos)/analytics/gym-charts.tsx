"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AXIS_TICK,
  SeriesTooltip,
  summarizePoints,
  useChartMotion,
} from "@/components/charts/chart-primitives";
import { axisFormatter } from "@/components/charts/line-trend-chart";

type SeriesPoint = { label: string; full?: string } & Record<
  string,
  string | number | null | undefined
>;

type SegmentShapeProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: Record<string, unknown>;
  value?: number | [number, number];
};

function SegmentShape({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  fill,
  value,
  roundTop,
}: SegmentShapeProps & { roundTop: boolean }) {
  const numeric = Array.isArray(value) ? value[1] : value;
  if (!(height > 0) || !(width > 0) || !(Number(numeric ?? 0) > 0)) return null;
  const r = roundTop ? Math.min(3, width / 2, height) : 0;
  const d = roundTop
    ? `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`
    : `M${x},${y} h${width} v${height} h${-width} Z`;
  return <path d={d} fill={fill} />;
}

/**
 * Weekly stacked volume for the top muscle groups. Rounds the top of each
 * stack even when the topmost series has no volume that week.
 */
export function VolumeByMuscleChart({
  data,
  series,
  height = 280,
}: {
  data: SeriesPoint[];
  series: { key: string; name: string; color: string }[];
  height?: number;
}) {
  const motion = useChartMotion();
  const keys = series.map((entry) => entry.key);
  const summary = series
    .map(
      (entry) =>
        `${entry.name}: ${summarizePoints(
          data.map((point) => ({
            label: point.full ?? point.label,
            value: typeof point[entry.key] === "number" ? (point[entry.key] as number) : null,
          })),
          "kg",
        )}`,
    )
    .join(" ");

  return (
    <div className="min-w-0">
    <div
      role="img"
      aria-label="Volume by muscle group stacked bar chart"
      className="w-full min-w-0"
      style={{ height }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 4, left: -8, bottom: 0 }}
          barCategoryGap="22%"
        >
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            interval="preserveStartEnd"
            minTickGap={20}
          />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={44}
            tickCount={4}
            tickFormatter={(value: number) => axisFormatter("kg")(Number(value))}
          />
          <Tooltip
            cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
            content={<SeriesTooltip format="kg" />}
          />
          {series.map((entry, index) => {
            const above = keys.slice(index + 1);
            const busy = series.length > 0;
            return (
              <Bar
                key={entry.key}
                dataKey={entry.key}
                name={entry.name}
                stackId="stack"
                fill={entry.color}
                maxBarSize={22}
                isAnimationActive={motion.isAnimationActive}
                animationDuration={motion.animationDuration}
                animationEasing={motion.animationEasing}
                shape={
                  busy
                    ? (props) => {
                        const p = props as unknown as SegmentShapeProps;
                        const payload = p.payload ?? {};
                        const roundTop = above.every(
                          (key) => !(Number(payload[key] ?? 0) > 0),
                        );
                        return (
                          <SegmentShape
                            x={p.x}
                            y={p.y}
                            width={p.width}
                            height={p.height}
                            fill={p.fill}
                            value={p.value}
                            roundTop={roundTop}
                          />
                        );
                      }
                    : undefined
                }
              />
            );
          })}
        </BarChart>
      </ResponsiveContainer>
    </div>
    <p className="sr-only">{summary}</p>
    </div>
  );
}

export type SessionWeekPoint = {
  label: string;
  full?: string;
  value: number;
  avg: number | null;
};

export function SessionsPerWeekChart({
  data,
  color,
  avgColor,
  height = 280,
}: {
  data: SessionWeekPoint[];
  color: string;
  avgColor: string;
  height?: number;
}) {
  const motion = useChartMotion();
  const summary = `Sessions: ${summarizePoints(
    data.map((point) => ({ label: point.full ?? point.label, value: point.value })),
    "number",
    "sessions",
  )} 4-week average: ${summarizePoints(
    data.map((point) => ({ label: point.full ?? point.label, value: point.avg })),
    "decimal",
  )}`;
  return (
    <div className="min-w-0">
    <div
      role="img"
      aria-label="Sessions per week bar chart with 4-week average line"
      className="w-full min-w-0"
      style={{ height }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 10, right: 8, left: -8, bottom: 0 }}
          barCategoryGap="30%"
        >
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            interval="preserveStartEnd"
            minTickGap={20}
          />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={34}
            tickCount={4}
            allowDecimals={false}
            tickFormatter={(value: number) => axisFormatter("number")(Number(value))}
          />
          <Tooltip
            cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
            content={<SeriesTooltip format="decimal" />}
          />
          <Bar
            dataKey="value"
            name="Sessions"
            fill={color}
            radius={[3, 3, 0, 0]}
            maxBarSize={10}
            isAnimationActive={motion.isAnimationActive}
            animationDuration={motion.animationDuration}
            animationEasing={motion.animationEasing}
          />
          <Line
            type="monotone"
            dataKey="avg"
            name="4-week avg"
            stroke={avgColor}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 3, strokeWidth: 0, fill: avgColor }}
            connectNulls
            isAnimationActive={motion.isAnimationActive}
            animationDuration={motion.animationDuration}
            animationEasing={motion.animationEasing}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
    <p className="sr-only">{summary}</p>
    </div>
  );
}
