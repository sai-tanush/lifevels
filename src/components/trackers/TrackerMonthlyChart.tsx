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
import type { TrackerMonthTotal } from "@/server/services/trackers";
import {
  AXIS_TICK,
  CHART_HEIGHT_CLASS,
  TooltipCard,
  TooltipRow,
  summarizePoints,
  useChartMotion,
} from "@/components/charts/chart-primitives";
import { cn } from "@/lib/utils";
import { formatValue } from "./format";

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

function MonthlyTooltip({ active, payload, unit }: TooltipContentProps & { unit: string }) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  const row = entry?.payload as TrackerMonthTotal | undefined;
  if (!row) return null;
  return (
    <TooltipCard heading={row.label}>
      <TooltipRow label="Total" value={`${formatValue(row.value)}${unit ? ` ${unit}` : ""}`} />
    </TooltipCard>
  );
}

export function TrackerMonthlyChart({
  data,
  unit,
  color,
}: {
  data: TrackerMonthTotal[];
  unit: string;
  color: string;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  let best: TrackerMonthTotal | null = null;
  for (const item of data) {
    if (!best || item.value > best.value) best = item;
  }
  const hasData = total > 0;
  const motion = useChartMotion();
  const summary = summarizePoints(
    data.map((item) => ({ label: item.label, value: item.value })),
    "decimal",
    unit || undefined,
  );

  return (
    <div className="min-w-0">
      <div className="mb-3">
        <h3 className="text-[14px] font-semibold leading-snug text-text">Monthly totals</h3>
        <p className="text-[12px] text-text-muted">
          {hasData && best && best.value > 0
            ? `Best month so far: ${best.label} with ${formatValue(best.value)}${unit ? ` ${unit}` : ""}.`
            : "No entries yet this year. The first log starts the chart."}
        </p>
      </div>
      {hasData ? (
        <>
          <div
            role="img"
            aria-label="Monthly totals bar chart"
            className={cn("w-full min-w-0", CHART_HEIGHT_CLASS)}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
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
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  width={44}
                  tickFormatter={(value) => compactNumber(Number(value))}
                />
                <Tooltip
                  cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
                  content={(props) => <MonthlyTooltip {...props} unit={unit} />}
                />
                <Bar
                  dataKey="value"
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
        <p className="text-[13px] text-text-muted">Log an entry above to start the chart.</p>
      )}
    </div>
  );
}
