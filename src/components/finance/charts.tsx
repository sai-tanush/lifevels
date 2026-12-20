"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMonth } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import {
  AXIS_TICK,
  CHART_HEIGHT_CLASS,
  CROSSHAIR_CURSOR,
  TooltipCard,
  TooltipRow,
  summarizePoints,
  useChartMotion,
} from "@/components/charts/chart-primitives";
import { entityColors } from "@/components/charts/entity-colors";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./category-icon";
import { categoryVisual } from "./category-visuals";
import { shortMonthLabel } from "./utils";

/* -------------------------------------------------------------------------- */
/* Shared tooltip                                                             */
/* -------------------------------------------------------------------------- */

type TooltipRow = {
  name?: string | number;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
};

type ChartTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<TooltipRow>;
  label?: string | number;
  kind?: "month" | "category" | "plain";
};

function ChartTooltip({ active, payload, label, kind = "month" }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const heading =
    typeof label === "string"
      ? kind === "month" && /^\d{4}-\d{2}$/.test(label)
        ? formatMonth(label)
        : label
      : label != null
        ? String(label)
        : "";
  return (
    <TooltipCard heading={heading}>
      {payload.map((row, index) => (
        <TooltipRow
          key={index}
          color={row.color}
          label={
            kind === "category"
              ? String(row.payload?.name ?? row.name ?? "")
              : String(row.name ?? "")
          }
          value={typeof row.value === "number" ? formatINR(row.value) : String(row.value ?? "")}
        />
      ))}
    </TooltipCard>
  );
}

const INCOME_COLOR = entityColors.income;
const EXPENSE_COLOR = entityColors.expense;

/* -------------------------------------------------------------------------- */
/* Income vs expense bar chart                                                */
/* -------------------------------------------------------------------------- */

export type IncomeExpensePoint = {
  month: string;
  income: number;
  expense: number;
};

export function IncomeExpenseChart({ data }: { data: IncomeExpensePoint[] }) {
  const motion = useChartMotion();
  const summary = `Income: ${summarizePoints(
    data.map((point) => ({ label: formatMonth(point.month, "short"), value: point.income })),
    "inr",
  )} Expense: ${summarizePoints(
    data.map((point) => ({ label: formatMonth(point.month, "short"), value: point.expense })),
    "inr",
  )}`;
  return (
    <div>
      <div className="mb-3 flex items-center gap-4 text-[12px] text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: INCOME_COLOR }}
            aria-hidden="true"
          />
          Income
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: EXPENSE_COLOR }}
            aria-hidden="true"
          />
          Expense
        </span>
      </div>
      <div
        role="img"
        aria-label="Monthly income versus expense bar chart"
        className={cn("w-full min-w-0", CHART_HEIGHT_CLASS)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -8 }} barGap={4}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
            <XAxis
              dataKey="month"
              tickFormatter={(value: string) => shortMonthLabel(value)}
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={8}
            />
            <YAxis
              tickFormatter={(value: number) => formatINR(value, { compact: true })}
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
              width={56}
              tickCount={4}
            />
            <Tooltip
              cursor={{ fill: "var(--bg-subtle)", stroke: "none" }}
              content={<ChartTooltip kind="month" />}
            />
            <Bar
              dataKey="income"
              name="Income"
              fill={INCOME_COLOR}
              radius={[2, 2, 0, 0]}
              maxBarSize={22}
              {...motion}
            />
            <Bar
              dataKey="expense"
              name="Expense"
              fill={EXPENSE_COLOR}
              radius={[2, 2, 0, 0]}
              maxBarSize={22}
              {...motion}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Expense by category donut                                                  */
/* -------------------------------------------------------------------------- */

export type DonutSlice = {
  categoryId: string | null;
  name: string;
  color: string;
  icon?: string;
  total: number;
};

export function CategoryDonutChart({ data }: { data: DonutSlice[] }) {
  const motion = useChartMotion();
  const slices = React.useMemo(() => {
    const top = data.slice(0, 5);
    const restTotal = data.slice(5).reduce((total, row) => total + row.total, 0);
    const withRest: Array<DonutSlice & { fill: string }> = top.map((row) => ({
      ...row,
      fill: categoryVisual({ name: row.name, icon: row.icon, color: row.color }).colorVar,
    }));
    if (restTotal > 0) {
      withRest.push({
        categoryId: null,
        name: "Other",
        color: "gray",
        icon: "circle",
        total: restTotal,
        fill: categoryVisual({ name: "Other", color: "gray" }).colorVar,
      });
    }
    return withRest;
  }, [data]);

  const total = slices.reduce((sum, row) => sum + row.total, 0);
  const summary = `${formatINR(total)} across ${slices.length} ${slices.length === 1 ? "category" : "categories"}: ${slices
    .map(
      (slice) =>
        `${slice.name} ${total > 0 ? Math.round((slice.total / total) * 100) : 0}% (${formatINR(slice.total)})`,
    )
    .join(", ")}.`;

  return (
    <div className="@container">
      <div className="grid items-center gap-5 @min-[460px]:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
        <div
          role="img"
          aria-label="Expense by category donut chart"
          className={cn("relative mx-auto w-full max-w-[200px]", CHART_HEIGHT_CLASS)}
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="total"
                nameKey="name"
                innerRadius={58}
                outerRadius={86}
                paddingAngle={1}
                stroke="none"
                {...motion}
              >
                {slices.map((slice) => (
                  <Cell key={slice.name} fill={slice.fill} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip kind="category" />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[11px] text-text-muted">Total</span>
            <span className="text-[14px] font-semibold tabular-nums text-text">
              {formatINR(total, { compact: true })}
            </span>
          </div>
        </div>
        <ul className="mx-auto min-w-0 w-full max-w-[320px] space-y-1.5 @min-[460px]:mx-0 @min-[460px]:max-w-none">
          {slices.map((slice) => (
            <li key={slice.name} className="flex items-center gap-2 text-[13px]">
              <CategoryIcon
                name={slice.name}
                icon={slice.icon}
                color={slice.color}
                size="xs"
              />
              <span className="min-w-0 flex-1 truncate text-text">{slice.name}</span>
              <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                {total > 0 ? Math.round((slice.total / total) * 100) : 0}%
              </span>
              <span className="w-[74px] shrink-0 text-right text-[12px] tabular-nums text-text sm:w-[84px]">
                {formatINR(slice.total)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Savings curve                                                              */
/* -------------------------------------------------------------------------- */

export type SavingsCurveDatum = {
  month: string;
  totalPaise: number;
  contributedPaise: number;
};

export function SavingsCurveChart({ data }: { data: SavingsCurveDatum[] }) {
  const motion = useChartMotion();
  const summary = summarizePoints(
    data.map((point) => ({ label: formatMonth(point.month, "short"), value: point.totalPaise })),
    "inr",
  );
  return (
    <div className="min-w-0">
    <div
      role="img"
      aria-label="Savings over time line chart"
      className={cn("w-full min-w-0", CHART_HEIGHT_CLASS)}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
          <XAxis
            dataKey="month"
            tickFormatter={(value: string) => shortMonthLabel(value)}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={8}
          />
          <YAxis
            tickFormatter={(value: number) => formatINR(value, { compact: true })}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
            width={56}
            tickCount={4}
          />
          <Tooltip cursor={CROSSHAIR_CURSOR} content={<ChartTooltip kind="month" />} />
          <Line
            type="monotone"
            dataKey="totalPaise"
            name="Saved"
            stroke="var(--accent)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 3, strokeWidth: 0, fill: "var(--accent)" }}
            {...motion}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
    <p className="sr-only">{summary}</p>
    </div>
  );
}
