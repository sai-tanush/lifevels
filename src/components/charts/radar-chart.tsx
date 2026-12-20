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
}: {
  data: RadarDatum[];
  height?: number;
}) {
  const motion = useChartMotion();
  return (
    <div className="h-[220px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart
          data={data}
          outerRadius="62%"
          margin={{ top: 22, right: 46, bottom: 22, left: 46 }}
        >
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
            {...motion}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
