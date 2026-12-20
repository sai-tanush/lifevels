"use client";

import * as React from "react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { entityColors } from "./entity-colors";

export type RadarDatum = {
  name: string;
  score: number;
  color?: string;
};

type RadarTooltipRow = {
  payload?: RadarDatum;
};

function RadarTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<RadarTooltipRow>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-[12px] text-popover-foreground shadow-[var(--shadow-popover)] tabular-nums">
      <p className="font-medium text-text">{row.name}</p>
      <p className="text-text-muted">Balance score {Math.round(row.score)} / 100</p>
    </div>
  );
}

export function LifeBalanceRadar({
  data,
  height = 260,
}: {
  data: RadarDatum[];
  height?: number;
}) {
  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis
            dataKey="name"
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Tooltip content={<RadarTooltip />} />
          <Radar
            dataKey="score"
            name="Balance"
            stroke={entityColors.accent}
            fill={entityColors.accent}
            fillOpacity={0.14}
            strokeWidth={1.75}
            isAnimationActive={false}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
