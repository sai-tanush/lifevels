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
    <div className="rounded-md border border-border bg-bg px-2 py-1 text-[12px] leading-snug text-text shadow-[var(--shadow-popover)] tabular-nums">
      <span className="text-text-muted">{row.label}</span>
      <span className="mx-1.5 text-text-muted">·</span>
      <span className="font-medium">
        {formatValue(row.value)}
        {unit ? ` ${unit}` : ""}
      </span>
    </div>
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
        <div className="h-[220px] w-full min-w-0 md:h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 8, right: 4, left: -6, bottom: 0 }}
              barCategoryGap="28%"
            >
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                dy={6}
                interval="preserveStartEnd"
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                width={44}
                tickFormatter={(value) => compactNumber(Number(value))}
              />
              <Tooltip
                cursor={{ fill: "var(--bg-subtle)" }}
                content={(props) => <MonthlyTooltip {...props} unit={unit} />}
              />
              <Bar
                dataKey="value"
                fill={color}
                radius={[2, 2, 0, 0]}
                maxBarSize={28}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-[13px] text-text-muted">Nothing to plot yet.</p>
      )}
    </div>
  );
}
