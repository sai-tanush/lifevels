"use client";

import * as React from "react";
import {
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
import { formatINR } from "@/lib/money";
import {
  AXIS_TICK,
  CHART_HEIGHT_CLASS,
  CROSSHAIR_CURSOR,
  SeriesTooltip,
  TooltipCard,
  TooltipRow,
  summarizePoints,
  useChartMotion,
} from "./chart-primitives";
import { cn } from "@/lib/utils";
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

export function CashflowBarChart({ data, height }: { data: CashflowPoint[]; height?: number }) {
  const motion = useChartMotion();
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);

  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const narrow = width > 0 && width < 520;
  const summary = [
    `Income: ${summarizePoints(
      data.map((point) => ({ label: point.full, value: point.incomePaise })),
      "inr",
    )}`,
    `Expense: ${summarizePoints(
      data.map((point) => ({ label: point.full, value: point.expensePaise })),
      "inr",
    )}`,
  ].join(" ");
  return (
    <div className="w-full min-w-0">
      <ChartLegend
        items={[
          { label: "Income", color: entityColors.income },
          { label: "Expense", color: entityColors.expense },
        ]}
      />
      <div
        ref={wrapRef}
        role="img"
        aria-label="Income vs expense bar chart"
        className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
        style={height ? { height } : undefined}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 4, right: 4, left: narrow ? 0 : -8, bottom: 0 }}
            barGap={narrow ? 2 : 4}
            barCategoryGap={narrow ? "18%" : "10%"}
          >
            <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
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
              width={narrow ? 44 : 56}
              tickCount={4}
              tickFormatter={(value: number) => formatINR(Number(value), { compact: true })}
            />
            <Tooltip
              cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
              content={<SeriesTooltip format="inr" />}
            />
            <Bar
              dataKey="incomePaise"
              name="Income"
              fill={entityColors.income}
              radius={[2, 2, 0, 0]}
              maxBarSize={narrow ? 14 : 22}
              {...motion}
            />
            <Bar
              dataKey="expensePaise"
              name="Expense"
              fill={entityColors.expense}
              radius={[2, 2, 0, 0]}
              maxBarSize={narrow ? 14 : 22}
              {...motion}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}

export type NetWorthPoint = {
  label: string;
  full: string;
  netWorthPaise: number;
  savingsPaise: number;
};

export function NetWorthChart({ data, height }: { data: NetWorthPoint[]; height?: number }) {
  const motion = useChartMotion();
  const summary = [
    `Net saved: ${summarizePoints(
      data.map((point) => ({ label: point.full, value: point.netWorthPaise })),
      "inr",
    )}`,
    `Savings contributions: ${summarizePoints(
      data.map((point) => ({ label: point.full, value: point.savingsPaise })),
      "inr",
    )}`,
  ].join(" ");
  return (
    <div className="w-full min-w-0">
      <ChartLegend
        items={[
          { label: "Net saved (income − expenses)", color: entityColors.netWorth },
          { label: "Savings contributions", color: entityColors.savings },
        ]}
      />
      <div
        role="img"
        aria-label="Net saved and savings contributions line chart"
        className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
        style={height ? { height } : undefined}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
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
            <Tooltip cursor={CROSSHAIR_CURSOR} content={<SeriesTooltip format="inr" />} />
            <Line
              type="monotone"
              dataKey="netWorthPaise"
              name="Net saved"
              stroke={entityColors.netWorth}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0, fill: entityColors.netWorth }}
              {...motion}
            />
            <Line
              type="monotone"
              dataKey="savingsPaise"
              name="Savings contributions"
              stroke={entityColors.savings}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0, fill: entityColors.savings }}
              {...motion}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">{summary}</p>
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
    <TooltipCard heading={point.full}>
      <TooltipRow
        color={entityColors.xp}
        label="XP earned"
        value={`${compactNumber(point.xp)} XP`}
      />
      <TooltipRow color={entityColors.level} label="Gym level" value={`Lv ${point.level}`} />
    </TooltipCard>
  );
}

export function GymXpChart({ data, height }: { data: GymXpPoint[]; height?: number }) {
  const motion = useChartMotion();
  const summary = [
    `XP earned: ${summarizePoints(
      data.map((point) => ({ label: point.full, value: point.xp })),
      "xp",
    )}`,
    `Gym level: ${summarizePoints(
      data.map((point) => ({ label: point.full, value: point.level })),
      "number",
    )}`,
  ].join(" ");
  return (
    <div className="w-full min-w-0">
      <ChartLegend
        items={[
          { label: "XP earned", color: entityColors.xp },
          { label: "Gym level (right axis)", color: entityColors.level },
        ]}
      />
      <div
        role="img"
        aria-label="XP earned and Gym level over time"
        className={cn("w-full min-w-0", !height && CHART_HEIGHT_CLASS)}
        style={height ? { height } : undefined}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 10, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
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
              width={40}
              tickCount={4}
              allowDecimals={false}
              tickFormatter={(value: number) => `L${Number(value)}`}
              label={{
                value: "Level",
                angle: 90,
                position: "insideRight",
                style: {
                  fill: "var(--text-muted)",
                  fontSize: 11,
                  textAnchor: "middle",
                },
              }}
            />
            <Tooltip
              content={<GymXpTooltip />}
              cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
            />
            <Bar
              yAxisId="xp"
              dataKey="xp"
              name="XP earned"
              fill={entityColors.xp}
              radius={[2, 2, 0, 0]}
              maxBarSize={20}
              {...motion}
            />
            <Line
              yAxisId="level"
              type="stepAfter"
              dataKey="level"
              name="Level"
              stroke={entityColors.level}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: entityColors.level }}
              {...motion}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}
