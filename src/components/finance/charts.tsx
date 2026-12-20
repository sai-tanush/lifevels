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
import { areaColorVar } from "@/lib/area-colors";
import { formatMonth } from "@/lib/dates";
import { formatINR } from "@/lib/money";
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
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-[12px] text-popover-foreground shadow-[var(--shadow-popover)]">
      {heading ? <p className="mb-1 font-medium text-text">{heading}</p> : null}
      <div className="space-y-0.5 tabular-nums">
        {payload.map((row, index) => (
          <div key={index} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-text-muted">
              {row.color ? (
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: row.color }}
                  aria-hidden="true"
                />
              ) : null}
              {kind === "category"
                ? String(row.payload?.name ?? row.name ?? "")
                : String(row.name ?? "")}
            </span>
            <span className="text-text">
              {typeof row.value === "number" ? formatINR(row.value) : String(row.value ?? "")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const INCOME_COLOR = "var(--area-green)";
const EXPENSE_COLOR = "var(--area-orange)";
const AXIS_TICK = { fill: "var(--text-muted)", fontSize: 11 };

/* -------------------------------------------------------------------------- */
/* Income vs expense bar chart                                                */
/* -------------------------------------------------------------------------- */

export type IncomeExpensePoint = {
  month: string;
  income: number;
  expense: number;
};

export function IncomeExpenseChart({ data }: { data: IncomeExpensePoint[] }) {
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
      <div className="h-[220px] w-full md:h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -8 }} barGap={4}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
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
              cursor={{ fill: "var(--bg-subtle)" }}
              content={<ChartTooltip kind="month" />}
            />
            <Bar
              dataKey="income"
              name="Income"
              fill={INCOME_COLOR}
              radius={[2, 2, 0, 0]}
              maxBarSize={22}
              animationDuration={180}
            />
            <Bar
              dataKey="expense"
              name="Expense"
              fill={EXPENSE_COLOR}
              radius={[2, 2, 0, 0]}
              maxBarSize={22}
              animationDuration={180}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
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
  total: number;
};

export function CategoryDonutChart({ data }: { data: DonutSlice[] }) {
  const slices = React.useMemo(() => {
    const top = data.slice(0, 5);
    const restTotal = data.slice(5).reduce((total, row) => total + row.total, 0);
    const withRest: Array<DonutSlice & { fill: string }> = top.map((row) => ({
      ...row,
      fill: areaColorVar(row.color),
    }));
    if (restTotal > 0) {
      withRest.push({
        categoryId: null,
        name: "Other",
        color: "gray",
        total: restTotal,
        fill: areaColorVar("gray"),
      });
    }
    return withRest;
  }, [data]);

  const total = slices.reduce((sum, row) => sum + row.total, 0);

  return (
    <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
      <div className="relative mx-auto h-[200px] w-full max-w-[220px]">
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
              animationDuration={180}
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
      <ul className="min-w-0 space-y-1.5">
        {slices.map((slice) => (
          <li key={slice.name} className="flex items-center gap-2 text-[13px]">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: slice.fill }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-text">{slice.name}</span>
            <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
              {total > 0 ? Math.round((slice.total / total) * 100) : 0}%
            </span>
            <span className="w-[84px] shrink-0 text-right text-[12px] tabular-nums text-text">
              {formatINR(slice.total)}
            </span>
          </li>
        ))}
      </ul>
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
  return (
    <div className="h-[220px] w-full md:h-[240px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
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
          <Tooltip content={<ChartTooltip kind="month" />} />
          <Line
            type="monotone"
            dataKey="totalPaise"
            name="Saved"
            stroke="var(--accent)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 3, strokeWidth: 0, fill: "var(--accent)" }}
            animationDuration={180}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
