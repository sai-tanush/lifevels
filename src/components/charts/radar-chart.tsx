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
import { TooltipCard, TooltipRow, useChartMotion } from "./chart-primitives";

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
    <TooltipCard heading={row.name}>
      <TooltipRow label="Balance score" value={`${Math.round(row.score)} / 100`} />
    </TooltipCard>
  );
}

export function LifeBalanceRadar({
  data,
  height = 280,
}: {
  data: RadarDatum[];
  height?: number;
}) {
  const motion = useChartMotion();
  const summary = data
    .map((item) => `${item.name}: ${Math.round(item.score)} out of 100`)
    .join(". ");
  return (
    <div className="min-w-0">
    <div
      role="img"
      aria-label="Life balance radar chart by area"
      className="w-full min-w-0"
      style={{ height }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart
          data={data}
          outerRadius="66%"
          margin={{ top: 28, right: 52, bottom: 28, left: 52 }}
        >
          <PolarGrid stroke="var(--chart-grid)" />
          <PolarAngleAxis
            dataKey="name"
            tickLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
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
            {...motion}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
    <p className="sr-only">{summary || "No balance scores yet."}</p>
    </div>
  );
}
