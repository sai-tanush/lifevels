"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AXIS_TICK,
  CHART_HEIGHT_CLASS,
  SeriesTooltip,
  useChartMotion,
  type TooltipFormat,
} from "./chart-primitives";
import { cn } from "@/lib/utils";
import { axisFormatter } from "./line-trend-chart";

export type BarPoint = { label: string; full?: string; value: number };

const decimalFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const integerFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

function barValueLabel(value: number, format: TooltipFormat): string {
  if (format === "decimal") return decimalFormatter.format(value);
  if (format === "percent") return `${integerFormatter.format(value)}%`;
  return integerFormatter.format(Math.round(value));
}

export function SimpleBarChart({
  data,
  color,
  format = "number",
  unit,
  height,
  yWidth = 40,
  showYAxis = true,
  xTickGap = 16,
  maxBarSize = 24,
  showValues = false,
  yDomain,
  yTicks,
}: {
  data: BarPoint[];
  color: string;
  format?: TooltipFormat;
  unit?: string;
  height?: number;
  yWidth?: number;
  showYAxis?: boolean;
  xTickGap?: number;
  maxBarSize?: number;
  showValues?: boolean;
  yDomain?: [number, number];
  yTicks?: number[];
}) {
  const motion = useChartMotion();
  return (
    <div
      className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
      style={height ? { height } : undefined}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 4, left: showYAxis ? -8 : 0, bottom: 0 }}
          barCategoryGap="28%"
        >
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            interval="preserveStartEnd"
            minTickGap={xTickGap}
          />
          {showYAxis ? (
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={yWidth}
              tickCount={4}
              domain={yDomain}
              ticks={yTicks}
              allowDecimals={format !== "number"}
              tickFormatter={(value: number) => axisFormatter(format)(Number(value))}
            />
          ) : null}
          <Tooltip
            cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
            content={<SeriesTooltip format={format} unit={unit} />}
          />
          <Bar
            dataKey="value"
            fill={color}
            radius={[2, 2, 0, 0]}
            maxBarSize={maxBarSize}
            {...motion}
          >
            {showValues ? (
              <LabelList
                dataKey="value"
                position="top"
                offset={5}
                fill="var(--text-muted)"
                fontSize={11}
                formatter={(value) => barValueLabel(Number(value), format)}
              />
            ) : null}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export type StackedPoint = { label: string; full?: string } & Record<
  string,
  string | number | null | undefined
>;

export function StackedBarChart({
  data,
  series,
  format = "number",
  unit,
  height,
  yWidth = 48,
}: {
  data: StackedPoint[];
  series: { key: string; name: string; color: string }[];
  format?: TooltipFormat;
  unit?: string;
  height?: number;
  yWidth?: number;
}) {
  const motion = useChartMotion();
  return (
    <div
      className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
      style={height ? { height } : undefined}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 4, left: -8, bottom: 0 }}
          barCategoryGap="26%"
        >
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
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
            width={yWidth}
            tickCount={4}
            tickFormatter={(value: number) => axisFormatter(format)(Number(value))}
          />
          <Tooltip
            cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
            content={<SeriesTooltip format={format} unit={unit} />}
          />
          {series.map((entry, index) => (
            <Bar
              key={entry.key}
              dataKey={entry.key}
              name={entry.name}
              stackId="stack"
              fill={entry.color}
              radius={index === series.length - 1 ? [2, 2, 0, 0] : [0, 0, 0, 0]}
              maxBarSize={24}
              {...motion}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
