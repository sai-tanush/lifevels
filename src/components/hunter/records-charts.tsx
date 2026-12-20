"use client";

import * as React from "react";
import {
  Area,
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
import { useReducedMotion } from "framer-motion";
import { formatNumber } from "./format";

const TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  backgroundColor: "rgba(10, 18, 36, 0.96)",
  border: "1px solid rgba(63, 169, 255, 0.55)",
  borderRadius: 0,
  boxShadow: "0 0 12px rgba(63, 169, 255, 0.25)",
  fontSize: 12,
  fontFamily: "var(--h-mono)",
  padding: "8px 10px",
};

const TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "#8FA9CC",
  fontSize: 10,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  marginBottom: 4,
};

const TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "#DCEBFF",
  padding: 0,
  fontSize: 11,
};

function shortDate(value: string): string {
  const [, month, day] = value.split("-");
  return `${day}/${month}`;
}

export function XPLevelChart({
  data,
}: {
  data: Array<{ date: string; xp: number; total: number; level: number }>;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="h-[240px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="rgba(63,169,255,0.14)"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tick={{ fill: "#8FA9CC", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            yAxisId="xp"
            tick={{ fill: "#8FA9CC", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={44}
            tickFormatter={(value: number) =>
              value >= 1000 ? `${Math.round(value / 100) / 10}k` : String(value)
            }
          />
          <YAxis
            yAxisId="level"
            orientation="right"
            tick={{ fill: "#F5C451", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={28}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            cursor={{ stroke: "rgba(63,169,255,0.35)", strokeDasharray: "3 3" }}
            formatter={(value, name) => {
              const numeric = typeof value === "number" ? value : Number(value);
              if (name === "level") return [`Lv ${formatNumber(numeric)}`, "Level"];
              return [`${formatNumber(numeric)} XP`, "Total XP"];
            }}
          />
          <Area
            yAxisId="xp"
            type="monotone"
            dataKey="total"
            name="total"
            stroke="#3FA9FF"
            strokeWidth={2}
            fill="#3FA9FF"
            fillOpacity={0.14}
            isAnimationActive={!reduceMotion}
            dot={false}
          />
          <Line
            yAxisId="level"
            type="monotone"
            dataKey="level"
            name="level"
            stroke="#F5C451"
            strokeWidth={2}
            dot={false}
            isAnimationActive={!reduceMotion}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MuscleVolumeChart({
  data,
}: {
  data: Array<{ muscle: string; label: string; loadKg: number; sets: number }>;
}) {
  const reduceMotion = useReducedMotion();
  const height = Math.max(200, data.length * 34 + 24);
  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="rgba(63,169,255,0.14)"
            horizontal={false}
          />
          <XAxis
            type="number"
            tick={{ fill: "#8FA9CC", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: number) =>
              value >= 1000 ? `${Math.round(value / 100) / 10}k` : String(value)
            }
          />
          <YAxis
            type="category"
            dataKey="label"
            width={72}
            tick={{ fill: "#8FA9CC", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            cursor={{ fill: "rgba(63,169,255,0.08)" }}
            formatter={(value, name, item) => {
              const numeric = typeof value === "number" ? value : Number(value);
              if (name === "sets") return [formatNumber(numeric), "Sets"];
              const sets = (item as { payload?: { sets?: number } } | undefined)?.payload?.sets;
              return [
                `${formatNumber(numeric)} kg${sets != null ? ` · ${sets} sets` : ""}`,
                "Load",
              ];
            }}
          />
          <Bar
            dataKey="loadKg"
            name="load"
            fill="#3FA9FF"
            radius={0}
            maxBarSize={18}
            isAnimationActive={!reduceMotion}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
