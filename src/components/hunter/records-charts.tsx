"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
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

/** e.g. "21 Dec" for chart tooltips. */
function tooltipDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

type XpPoint = { date: string; xp: number; total: number; level: number };
type XpChartPoint = XpPoint & { levelUp: boolean; levelsGained: number };

function XpBarShape({ x, y, width, height }: BarShapeProps) {
  if (!Number.isFinite(height) || height <= 0 || width <= 0) return <g />;
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      fill="url(#hunter-xp-bar-grad)"
      filter="url(#hunter-xp-bar-glow)"
    />
  );
}

function DiamondMarker({ cx, cy }: { cx?: number; cy?: number }) {
  if (cx == null || cy == null) return <g />;
  return (
    <path
      d={`M ${cx} ${cy - 5.5} L ${cx + 5.5} ${cy} L ${cx} ${cy + 5.5} L ${cx - 5.5} ${cy} Z`}
      fill="#F5C451"
      stroke="#FFF4D6"
      strokeWidth={1}
      style={{ filter: "drop-shadow(0 0 5px rgba(245, 196, 81, 0.85))" }}
    />
  );
}

function XPChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: XpChartPoint }>;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div style={TOOLTIP_CONTENT_STYLE}>
      <div style={{ ...TOOLTIP_ITEM_STYLE, color: "#DCEBFF", fontWeight: 700 }}>
        <span style={{ color: "#8FA9CC", fontWeight: 400 }}>{tooltipDate(point.date)}</span>
        <span style={{ color: "#8FA9CC" }}> · </span>
        <span style={{ color: "#7CC7FF" }}>+{formatNumber(point.xp)} XP</span>
      </div>
      <div style={{ ...TOOLTIP_ITEM_STYLE, color: "#F5C451", marginTop: 3, fontSize: 10 }}>
        Level {formatNumber(point.level)}
        {point.levelUp
          ? ` · Level up${point.levelsGained > 1 ? ` +${point.levelsGained}` : ""}`
          : ""}
      </div>
    </div>
  );
}

export function XPLevelChart({ data }: { data: XpPoint[] }) {
  const reduceMotion = useReducedMotion();
  const points = React.useMemo<XpChartPoint[]>(() => {
    const byDate = new Map<string, XpPoint>();
    for (const point of data) {
      const existing = byDate.get(point.date);
      byDate.set(point.date, existing ? { ...point, xp: existing.xp + point.xp } : point);
    }
    return [...byDate.values()].map((point, index, list) => {
      const previousLevel = index > 0 ? list[index - 1]!.level : point.level;
      const levelsGained = Math.max(0, point.level - previousLevel);
      return { ...point, levelUp: index > 0 && levelsGained > 0, levelsGained };
    });
  }, [data]);
  const levelUps = React.useMemo(() => points.filter((point) => point.levelUp), [points]);

  return (
    <div className="h-[250px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={points}
          barCategoryGap="34%"
          margin={{ top: 14, right: 4, left: -8, bottom: 0 }}
        >
          <defs>
            <linearGradient id="hunter-xp-bar-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9BD8FF" stopOpacity={0.98} />
              <stop offset="55%" stopColor="#3FA9FF" stopOpacity={0.92} />
              <stop offset="100%" stopColor="#1C6BD1" stopOpacity={0.55} />
            </linearGradient>
            <filter id="hunter-xp-bar-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="1.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(63,169,255,0.14)" vertical={false} />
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
            tick={{ fill: "#8FA9CC", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={44}
            domain={[0, "auto"]}
            allowDecimals={false}
            tickCount={4}
            tickFormatter={(value: number) =>
              value >= 1000 ? `${Math.round(value / 100) / 10}k` : String(value)
            }
          />
          <Tooltip content={<XPChartTooltip />} cursor={{ fill: "rgba(63,169,255,0.06)" }} />
          <Bar
            yAxisId={0}
            dataKey="xp"
            name="XP gained"
            shape={XpBarShape}
            maxBarSize={12}
            isAnimationActive={!reduceMotion}
            animationDuration={500}
          />
          {levelUps.map((point) => (
            <ReferenceDot
              key={point.date}
              x={point.date}
              y={point.xp}
              r={5.5}
              shape={DiamondMarker}
              zIndex={10}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function MuscleBarShape({ x, y, width, height }: BarShapeProps) {
  if (!Number.isFinite(width) || width <= 0 || height <= 0) return <g />;
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      fill="url(#hunter-muscle-grad)"
      filter="url(#hunter-muscle-glow)"
    />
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
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 84, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="hunter-muscle-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1C6BD1" stopOpacity={0.55} />
              <stop offset="55%" stopColor="#3FA9FF" stopOpacity={0.92} />
              <stop offset="100%" stopColor="#9BD8FF" stopOpacity={1} />
            </linearGradient>
            <filter id="hunter-muscle-glow" x="-20%" y="-80%" width="140%" height="260%">
              <feGaussianBlur stdDeviation="1.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(63,169,255,0.14)" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fill: "#8FA9CC", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            domain={[0, (dataMax: number) => Math.max(1, Math.ceil(dataMax * 1.14))]}
            tickCount={3}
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
            cursor={{ fill: "rgba(63,169,255,0.06)" }}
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
            fill="url(#hunter-muscle-grad)"
            radius={0}
            maxBarSize={18}
            shape={MuscleBarShape}
            isAnimationActive={!reduceMotion}
            animationDuration={500}
          >
            <LabelList
              dataKey="loadKg"
              position="right"
              offset={8}
              formatter={(value: unknown) => `${formatNumber(Number(value))} kg`}
              style={{
                fill: "#7CC7FF",
                fontFamily: "var(--h-mono)",
                fontSize: 10,
                fontWeight: 700,
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
