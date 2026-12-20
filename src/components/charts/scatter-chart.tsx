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
import { AXIS_TICK } from "./chart-primitives";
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
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-[12px] text-popover-foreground shadow-[var(--shadow-popover)] tabular-nums">
      <p className="mb-0.5 font-medium text-text">{formatDate(point.date)}</p>
      <p className="text-text-muted">
        {point.sleepHours.toFixed(1)} h sleep · mood {point.mood}/5
      </p>
    </div>
  );
}

export function SleepMoodScatter({
  points,
  height = 220,
}: {
  points: SleepMoodPoint[];
  height?: number;
}) {
  const minSleep = Math.min(...points.map((point) => point.sleepHours));
  const maxSleep = Math.max(...points.map((point) => point.sleepHours));
  const xDomain: [number, number] = [
    Math.floor((minSleep - 0.3) * 2) / 2,
    Math.ceil((maxSleep + 0.3) * 2) / 2,
  ];
  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 10, right: 12, left: -8, bottom: 4 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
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
          <Tooltip content={<ScatterTooltip />} cursor={{ strokeDasharray: "3 3" }} />
          <Scatter
            data={points}
            fill={entityColors.mood}
            fillOpacity={0.55}
            isAnimationActive={false}
          />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
