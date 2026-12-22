"use client";

import * as React from "react";
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDate } from "@/lib/dates";
import {
  AXIS_TICK,
  CHART_HEIGHT_CLASS,
  CROSSHAIR_CURSOR,
  TooltipCard,
  TooltipRow,
  useChartMotion,
} from "./chart-primitives";
import { cn } from "@/lib/utils";
import { entityColors } from "./entity-colors";

export type SleepMoodPoint = {
  date: string;
  sleepHours: number;
  mood: number;
};

type ScatterTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SleepMoodPoint }>;
};

function ScatterTooltip({ active, payload }: ScatterTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <TooltipCard heading={formatDate(point.date)}>
      <TooltipRow label="Sleep" value={`${point.sleepHours.toFixed(1)} h`} />
      <TooltipRow label="Mood" value={`${point.mood}/5`} />
    </TooltipCard>
  );
}

export function SleepMoodScatter({
  points,
  height,
}: {
  points: SleepMoodPoint[];
  height?: number;
}) {
  const motion = useChartMotion();
  const minSleep = Math.min(...points.map((point) => point.sleepHours));
  const maxSleep = Math.max(...points.map((point) => point.sleepHours));
  const xDomain: [number, number] = [
    Math.floor((minSleep - 0.3) * 2) / 2,
    Math.ceil((maxSleep + 0.3) * 2) / 2,
  ];
  const minMood = Math.min(...points.map((point) => point.mood));
  const maxMood = Math.max(...points.map((point) => point.mood));
  const summary = `${points.length} ${points.length === 1 ? "day" : "days"} plotted. Sleep ranges from ${minSleep.toFixed(1)} to ${maxSleep.toFixed(1)} hours; mood ranges from ${minMood} to ${maxMood} out of 5.`;
  return (
    <div className="min-w-0">
    <div
      role="img"
      aria-label="Sleep versus mood scatter plot"
      className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
      style={height ? { height } : undefined}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 10, right: 12, left: -8, bottom: 4 }}>
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            type="number"
            dataKey="sleepHours"
            name="Sleep"
            domain={xDomain}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickCount={5}
            tickFormatter={(value: number) => `${value}h`}
          />
          <YAxis
            type="number"
            dataKey="mood"
            name="Mood"
            domain={[0.5, 5.5]}
            ticks={[1, 2, 3, 4, 5]}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={28}
          />
          <Tooltip content={<ScatterTooltip />} cursor={CROSSHAIR_CURSOR} />
          <Scatter data={points} fill={entityColors.mood} fillOpacity={0.55} {...motion} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
    <p className="sr-only">{summary}</p>
    </div>
  );
}
