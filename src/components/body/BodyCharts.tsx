"use client";

import type { ReactNode } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { BodyMetricPoint, WeightPoint } from "@/server/services/body";
import {
  BODY_METRIC_FIELDS,
  BODY_METRIC_KEYS,
  type BodyMetricKey,
  type BodyTargets,
} from "./metrics";
import { formatMetric, shortDate } from "./format";

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

function chartDomain(values: number[], target?: number): [number, number] {
  const all = target != null ? [...values, target] : values;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || Math.max(Math.abs(max) * 0.1, 1);
  const pad = span * 0.14;
  return [Math.round((min - pad) * 10) / 10, Math.round((max + pad) * 10) / 10];
}

type SeriesTooltipProps = TooltipContentProps & {
  unit: string;
};

function SeriesTooltip({ active, payload, label, unit }: SeriesTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const date = String(label ?? "");
  return (
    <div className="rounded-md border border-border bg-bg px-2 py-1 text-[12px] leading-snug text-text shadow-[var(--shadow-popover)] tabular-nums">
      <div className="text-text-muted">{shortDate(date)}</div>
      {payload.map((entry) => {
        const value = Number(entry.value);
        if (!Number.isFinite(value)) return null;
        return (
          <div
            key={String(entry.dataKey ?? entry.name ?? "value")}
            className="flex items-baseline gap-2"
          >
            <span className="text-text-muted">{entry.name}</span>
            <span className="ml-auto font-medium">
              {unit === "steps" ? compactNumber(value) : formatMetric(value)}
              {unit && unit !== "%" && unit !== "steps" ? ` ${unit}` : unit === "%" ? "%" : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ChartFrame({
  title,
  takeaway,
  children,
}: {
  title: string;
  takeaway: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-3">
        <h3 className="text-[14px] font-semibold leading-snug text-text">{title}</h3>
        <p className="text-[12px] text-text-muted">{takeaway}</p>
      </div>
      <div className="h-[200px] w-full min-w-0 md:h-[220px]">{children}</div>
    </div>
  );
}

function WeightChart({ data, target }: { data: WeightPoint[]; target?: number }) {
  const latest = data[data.length - 1];
  const takeaway = `Latest ${formatMetric(latest.weight)} kg; 7-day average ${formatMetric(latest.movingAvg)} kg.${
    target != null ? ` Target ${formatMetric(target)} kg.` : ""
  }`;
  const values = data.flatMap((point) => [point.weight, point.movingAvg]);
  const domain = chartDomain(values, target);
  return (
    <ChartFrame title="Weight" takeaway={takeaway}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
            tickMargin={8}
            minTickGap={28}
          />
          <YAxis
            domain={domain}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
            width={44}
            tickFormatter={(value) => formatMetric(Number(value))}
          />
          <Tooltip
            content={(props) => <SeriesTooltip {...props} unit="kg" />}
            cursor={{ stroke: "var(--border)" }}
          />
          {target != null ? (
            <ReferenceLine
              y={target}
              stroke="var(--text-muted)"
              strokeDasharray="3 3"
              ifOverflow="extendDomain"
              label={{
                value: `Target ${formatMetric(target)}`,
                position: "insideTopRight",
                fill: "var(--text-muted)",
                fontSize: 11,
              }}
            />
          ) : null}
          <Line
            type="monotone"
            dataKey="weight"
            name="Weight"
            stroke="var(--accent)"
            strokeWidth={1.75}
            dot={{ r: 2.5, strokeWidth: 0, fill: "var(--accent)" }}
            activeDot={{ r: 4, strokeWidth: 0, fill: "var(--accent)" }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="movingAvg"
            name="7-day avg"
            stroke="var(--area-gray)"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            dot={false}
            activeDot={{ r: 3, strokeWidth: 0, fill: "var(--area-gray)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

function MetricChart({
  metric,
  data,
  target,
}: {
  metric: BodyMetricKey;
  data: BodyMetricPoint[];
  target?: number;
}) {
  const config = BODY_METRIC_FIELDS[metric];
  const latest = data[data.length - 1];
  const takeaway = `Latest ${formatMetric(latest.value)}${config.unit === "%" ? "%" : ` ${config.unit}`}.${
    target != null
      ? ` Target ${formatMetric(target)}${config.unit === "%" ? "%" : ` ${config.unit}`}.`
      : ""
  }`;
  const domain = chartDomain(
    data.map((point) => point.value),
    target,
  );
  const unitLabel = config.unit === "steps" ? "steps" : config.unit;
  return (
    <ChartFrame title={config.label} takeaway={takeaway}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
            tickMargin={8}
            minTickGap={28}
          />
          <YAxis
            domain={domain}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
            width={44}
            tickFormatter={(value) =>
              config.unit === "steps" ? compactNumber(Number(value)) : formatMetric(Number(value))
            }
          />
          <Tooltip
            content={(props) => <SeriesTooltip {...props} unit={unitLabel} />}
            cursor={{ stroke: "var(--border)" }}
          />
          {target != null ? (
            <ReferenceLine
              y={target}
              stroke="var(--text-muted)"
              strokeDasharray="3 3"
              ifOverflow="extendDomain"
              label={{
                value: `Target ${formatMetric(target)}`,
                position: "insideTopRight",
                fill: "var(--text-muted)",
                fontSize: 11,
              }}
            />
          ) : null}
          <Line
            type="monotone"
            dataKey="value"
            name={config.label}
            stroke="var(--accent)"
            strokeWidth={1.75}
            dot={{ r: 2.5, strokeWidth: 0, fill: "var(--accent)" }}
            activeDot={{ r: 4, strokeWidth: 0, fill: "var(--accent)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function BodyCharts({
  series,
  weightSeries,
  targets,
}: {
  series: Record<BodyMetricKey, BodyMetricPoint[]>;
  weightSeries: WeightPoint[];
  targets: BodyTargets;
}) {
  const secondary = BODY_METRIC_KEYS.filter(
    (metric) => metric !== "weight" && series[metric].length > 0,
  );
  if (weightSeries.length === 0 && secondary.length === 0) return null;

  return (
    <div className="space-y-8">
      {weightSeries.length > 0 ? <WeightChart data={weightSeries} target={targets.weight} /> : null}
      {secondary.length > 0 ? (
        <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
          {secondary.map((metric) => (
            <MetricChart
              key={metric}
              metric={metric}
              data={series[metric]}
              target={targets[metric]}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
