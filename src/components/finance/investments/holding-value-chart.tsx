"use client";

import { ChartEmpty, ChartLegend } from "@/components/charts/chart-frame";
import { LineTrendChart } from "@/components/charts/lazy";
import { entityColors } from "@/components/charts/entity-colors";
import type { HoldingTimelinePoint } from "./investment-utils";

export function HoldingValueChart({ points }: { points: HoldingTimelinePoint[] }) {
  if (points.length === 0) {
    return <ChartEmpty message="No value history yet." />;
  }
  return (
    <div>
      <ChartLegend
        items={[
          { label: "Value", color: entityColors.netWorth },
          { label: "Invested", color: "var(--text-muted)" },
        ]}
      />
      <LineTrendChart
        data={points.map((point) => ({
          label: point.label,
          full: point.full,
          value: point.valuePaise,
          invested: point.investedPaise,
        }))}
        series={[
          { key: "value", name: "Value", color: entityColors.netWorth },
          {
            key: "invested",
            name: "Invested",
            color: "var(--text-muted)",
            strokeWidth: 1.25,
            dashed: true,
          },
        ]}
        format="inr"
        height={240}
        ariaLabel="Investment value and invested amount over time"
      />
    </div>
  );
}
