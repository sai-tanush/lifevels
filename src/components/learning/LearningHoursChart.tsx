"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { LearningMonthHours } from "@/server/services/learning";
import {
  AXIS_TICK,
  CHART_HEIGHT_CLASS,
  TooltipCard,
  TooltipRow,
  summarizePoints,
  useChartMotion,
} from "@/components/charts/chart-primitives";
import { cn } from "@/lib/utils";
import { formatHours, formatMinutesHours } from "./format";

function axisValue(value: number, minutes: boolean): string {
  const formatted = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
  return minutes ? `${formatted}m` : `${formatted}h`;
}

function HoursTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  const row = entry?.payload as LearningMonthHours | undefined;
  if (!row) return null;
  return (
    <TooltipCard heading={row.label}>
      <TooltipRow label="Study time" value={formatMinutesHours(row.minutes)} />
    </TooltipCard>
  );
}

export function LearningHoursChart({
  data,
  color,
  year,
}: {
  data: LearningMonthHours[];
  color: string;
  year: number;
}) {
  const totalMinutes = data.reduce((sum, item) => sum + item.minutes, 0);
  let best: LearningMonthHours | null = null;
  for (const item of data) {
    if (!best || item.minutes > best.minutes) best = item;
  }
  const hasData = totalMinutes > 0;
  const useMinutes = totalMinutes < 60;
  const maxMinutes = Math.max(0, ...data.map((item) => item.minutes));
  const minuteStep = Math.max(1, Math.ceil(maxMinutes / 4));
  const minuteMax = useMinutes
    ? Math.max(minuteStep, Math.ceil(Math.max(1, maxMinutes) / minuteStep) * minuteStep)
    : undefined;
  const minuteTicks =
    useMinutes && minuteMax != null
      ? Array.from(
          { length: Math.floor(minuteMax / minuteStep) + 1 },
          (_, index) => index * minuteStep,
        )
      : undefined;
  const chartData = data.map((item) => ({
    ...item,
    plotValue: useMinutes ? item.minutes : item.hours,
  }));
  const motion = useChartMotion();
  const summary = summarizePoints(
    data.map((item) => ({
      label: item.label,
      value: useMinutes ? item.minutes : item.hours,
    })),
    useMinutes ? "number" : "hours",
    useMinutes ? "min" : undefined,
  );

  return (
    <div className="min-w-0">
      <div className="mb-3">
        <h3 className="text-[14px] font-semibold leading-snug text-text">Study time by month</h3>
        <p className="text-[12px] text-text-muted">
          {hasData && best
            ? `${best.label} was the biggest month with ${formatHours(best.minutes)}. ${formatHours(totalMinutes)} logged in ${year}.`
            : `No study sessions logged in ${year} yet. The first session starts the chart.`}
        </p>
      </div>
      {hasData ? (
        <>
          <div
            role="img"
            aria-label="Study time by month bar chart"
            className={cn("w-full min-w-0", CHART_HEIGHT_CLASS)}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 4, left: -6, bottom: 0 }}
                barCategoryGap="28%"
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  tickMargin={8}
                  interval="preserveStartEnd"
                />
                <YAxis
                  dataKey="plotValue"
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  width={44}
                  domain={useMinutes && minuteMax != null ? [0, minuteMax] : undefined}
                  ticks={minuteTicks}
                  allowDecimals={!useMinutes}
                  tickFormatter={(value) => axisValue(Number(value), useMinutes)}
                />
                <Tooltip
                  cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
                  content={(props) => <HoursTooltip {...props} />}
                />
                <Bar
                  dataKey="plotValue"
                  fill={color}
                  radius={[2, 2, 0, 0]}
                  maxBarSize={28}
                  {...motion}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="sr-only">{summary}</p>
        </>
      ) : (
        <p className="text-[13px] text-text-muted">Log a session above to start the chart.</p>
      )}
    </div>
  );
}
