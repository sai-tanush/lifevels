"use client";

import { ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart } from "@/components/charts/line-trend-chart";
import { startOfISOWeek } from "@/lib/dates";
import type { BodyMetricPoint, WeightPoint } from "@/server/services/body";
import {
  BODY_METRIC_FIELDS,
  BODY_METRIC_KEYS,
  type BodyMetricKey,
  type BodyTargets,
} from "./metrics";
import { formatMetric } from "./format";
import { formatDayMonth as shortDate } from "@/lib/dates";

function chartDomain(values: number[], target?: number): [number, number] {
  const all = target != null ? [...values, target] : values;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || Math.max(Math.abs(max) * 0.1, 2);
  const pad = span * 0.14;
  return [Math.round((min - pad) * 10) / 10, Math.round((max + pad) * 10) / 10];
}

/** Collapse daily readings into Monday-start weekly averages. */
function weeklyAverage(points: BodyMetricPoint[]): BodyMetricPoint[] {
  const weeks = new Map<string, { sum: number; count: number }>();
  for (const point of points) {
    const start = startOfISOWeek(point.date);
    const entry = weeks.get(start) ?? { sum: 0, count: 0 };
    entry.sum += point.value;
    entry.count += 1;
    weeks.set(start, entry);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, entry]) => ({
      date: start,
      value: Math.round((entry.sum / entry.count) * 10) / 10,
    }));
}

function unitSuffix(unit: string): string {
  if (!unit) return "";
  return unit === "%" ? "%" : ` ${unit}`;
}

function WeightChart({ data, target }: { data: WeightPoint[]; target?: number }) {
  const latest = data[data.length - 1];
  const takeaway = `Latest ${formatMetric(latest.weight)} kg · 7-day average ${formatMetric(latest.movingAvg)} kg${
    target != null ? ` · target ${formatMetric(target)} kg` : ""
  }.`;
  const values = data.flatMap((point) => [point.weight, point.movingAvg]);
  const domain = chartDomain(values, target);
  return (
    <ChartFrame title="Weight" takeaway={takeaway}>
      <ChartLegend
        items={[
          { label: "Daily weight", color: entityColors.weight },
          { label: "7-day average", color: entityColors.movingAvg },
        ]}
      />
      <LineTrendChart
        data={data.map((point) => ({
          label: shortDate(point.date),
          full: shortDate(point.date),
          weight: point.weight,
          movingAvg: point.movingAvg,
        }))}
        series={[
          {
            key: "weight",
            name: "Weight",
            color: entityColors.weight,
            strokeWidth: 1.5,
            dot: data.length <= 1,
          },
          {
            key: "movingAvg",
            name: "7-day avg",
            color: entityColors.movingAvg,
            strokeWidth: 2.5,
            dot: data.length <= 1,
          },
        ]}
        format="decimal"
        unit="kg"
        yDomain={domain}
        referenceLine={
          target != null ? { y: target, label: `Target ${formatMetric(target)} kg` } : undefined
        }
      />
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
  const suffix = unitSuffix(config.unit);
  const takeaway = `Latest ${formatMetric(latest.value)}${suffix}${
    target != null ? ` · target ${formatMetric(target)}${suffix}` : ""
  }.`;
  const domain = chartDomain(
    data.map((point) => point.value),
    target,
  );
  return (
    <ChartFrame title={config.label} takeaway={takeaway}>
      <LineTrendChart
        data={data.map((point) => ({
          label: shortDate(point.date),
          full: shortDate(point.date),
          value: point.value,
        }))}
        series={[
          {
            key: "value",
            name: config.label,
            color: metric === "bodyFat" ? entityColors.bodyFat : entityColors.accent,
          },
        ]}
        format={metric === "bodyFat" ? "percent" : "decimal"}
        unit={config.unit === "%" ? "" : config.unit}
        yDomain={domain}
        referenceLine={
          target != null
            ? { y: target, label: `Target ${formatMetric(target)}${suffix}` }
            : undefined
        }
      />
    </ChartFrame>
  );
}

function WeeklyMetricChart({
  metric,
  data,
  target,
}: {
  metric: BodyMetricKey;
  data: BodyMetricPoint[];
  target?: number;
}) {
  const config = BODY_METRIC_FIELDS[metric];
  const weekly = weeklyAverage(data);
  const latest = weekly[weekly.length - 1];
  const overall = data.reduce((sum, point) => sum + point.value, 0) / Math.max(1, data.length);
  const suffix = unitSuffix(config.unit);
  const isSteps = metric === "steps";
  const takeaway = `Weekly average · latest ${formatMetric(latest.value)}${suffix}, overall ${formatMetric(overall)}${suffix}${
    target != null ? ` · target ${formatMetric(target)}${suffix}` : ""
  }.`;
  const domain = chartDomain(
    weekly.map((point) => point.value),
    target,
  );
  const color = metric === "sleepHours" ? entityColors.sleep : entityColors.body;
  return (
    <ChartFrame title={config.label} takeaway={takeaway}>
      <LineTrendChart
        data={weekly.map((point) => ({
          label: shortDate(point.date),
          full: `Week of ${shortDate(point.date)}`,
          value: point.value,
        }))}
        series={[
          {
            key: "value",
            name: isSteps ? "Weekly avg steps" : "Weekly avg sleep",
            color,
            strokeWidth: 2,
            dot: weekly.length <= 12,
          },
        ]}
        format={isSteps ? "number" : "decimal"}
        unit={isSteps ? "steps" : "h"}
        yDomain={domain}
        referenceLine={
          target != null
            ? { y: target, label: `Target ${formatMetric(target)}${suffix}` }
            : undefined
        }
      />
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
        <div className="grid gap-x-8 gap-y-8 @min-[720px]:grid-cols-2">
          {secondary.map((metric) =>
            metric === "sleepHours" || metric === "steps" ? (
              <WeeklyMetricChart
                key={metric}
                metric={metric}
                data={series[metric]}
                target={targets[metric]}
              />
            ) : (
              <MetricChart
                key={metric}
                metric={metric}
                data={series[metric]}
                target={targets[metric]}
              />
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
