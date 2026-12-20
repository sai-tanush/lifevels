"use client";

import * as React from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatINR } from "@/lib/money";
import { AXIS_TICK, SeriesTooltip } from "./chart-primitives";
import { ChartLegend } from "./chart-frame";
import { entityColors } from "./entity-colors";
import { axisFormatter } from "./line-trend-chart";

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

export type CashflowPoint = {
  label: string;
  full: string;
  incomePaise: number;
  expensePaise: number;
};

export function CashflowBarChart({
  data,
  height = 240,
}: {
  data: CashflowPoint[];
  height?: number;
}) {
  return (
    <div className="w-full min-w-0">
      <ChartLegend
        items={[
          { label: "Income", color: entityColors.income },
          { label: "Expense", color: entityColors.expense },
        ]}
      />
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 4, left: -8, bottom: 0 }} barGap={4}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval="preserveStartEnd"
              minTickGap={12}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={56}
              tickCount={4}
              tickFormatter={(value: number) => formatINR(Number(value), { compact: true })}
            />
            <Tooltip
              cursor={{ fill: "var(--bg-subtle)" }}
              content={<SeriesTooltip format="inr" />}
            />
            <Bar
              dataKey="incomePaise"
              name="Income"
              fill={entityColors.income}
              radius={[2, 2, 0, 0]}
              maxBarSize={22}
              isAnimationActive={false}
            />
            <Bar
              dataKey="expensePaise"
              name="Expense"
              fill={entityColors.expense}
              radius={[2, 2, 0, 0]}
              maxBarSize={22}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export type NetWorthPoint = {
  label: string;
  full: string;
  netWorthPaise: number;
  savingsPaise: number;
};

export function NetWorthChart({
  data,
  height = 240,
}: {
  data: NetWorthPoint[];
  height?: number;
}) {
  return (
    <div className="w-full min-w-0">
      <ChartLegend
        items={[
          { label: "Net saved (income − expenses)", color: entityColors.netWorth },
          { label: "Savings contributions", color: entityColors.savings },
        ]}
      />
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval="preserveStartEnd"
              minTickGap={12}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={56}
              tickCount={4}
              tickFormatter={(value: number) => formatINR(Number(value), { compact: true })}
            />
            <Tooltip
              cursor={{ stroke: "var(--border)" }}
              content={<SeriesTooltip format="inr" />}
            />
            <Line
              type="monotone"
              dataKey="netWorthPaise"
              name="Net saved"
              stroke={entityColors.netWorth}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0, fill: entityColors.netWorth }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="savingsPaise"
              name="Savings contributions"
              stroke={entityColors.savings}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0, fill: entityColors.savings }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export type GymXpPoint = {
  label: string;
  full: string;
  xp: number;
  totalXp: number;
  level: number;
};

type GymTooltipRow = {
  payload?: GymXpPoint;
};

function GymXpTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<GymTooltipRow>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-[12px] text-popover-foreground shadow-[var(--shadow-popover)] tabular-nums">
      <p className="mb-1 font-medium text-text">{point.full}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-text-muted">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: entityColors.xp }}
            aria-hidden="true"
          />
          XP earned
        </span>
        <span className="text-text">{compactNumber(point.xp)} XP</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-text-muted">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: entityColors.level }}
            aria-hidden="true"
          />
          Level
        </span>
        <span className="text-text">Lv {point.level}</span>
      </div>
    </div>
  );
}

export function GymXpChart({
  data,
  height = 240,
}: {
  data: GymXpPoint[];
  height?: number;
}) {
  return (
    <div className="w-full min-w-0">
      <ChartLegend
        items={[
          { label: "XP earned", color: entityColors.xp },
          { label: "Level", color: entityColors.level },
        ]}
      />
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 0, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval="preserveStartEnd"
              minTickGap={12}
            />
            <YAxis
              yAxisId="xp"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={44}
              tickCount={4}
              tickFormatter={(value: number) => axisFormatter("xp")(Number(value))}
            />
            <YAxis
              yAxisId="level"
              orientation="right"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={32}
              tickCount={4}
              allowDecimals={false}
              tickFormatter={(value: number) => `L${Number(value)}`}
            />
            <Tooltip content={<GymXpTooltip />} cursor={{ fill: "var(--bg-subtle)" }} />
            <Bar
              yAxisId="xp"
              dataKey="xp"
              name="XP earned"
              fill={entityColors.xp}
              radius={[2, 2, 0, 0]}
              maxBarSize={20}
              isAnimationActive={false}
            />
            <Line
              yAxisId="level"
              type="monotone"
              dataKey="level"
              name="Level"
              stroke={entityColors.level}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: entityColors.level }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
