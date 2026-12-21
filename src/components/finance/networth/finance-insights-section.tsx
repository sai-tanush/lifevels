"use client";

import * as React from "react";
import Link from "next/link";
import { ChartEmpty, ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { ChartSkeleton } from "@/components/charts/chart-skeleton";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart } from "@/components/charts/lazy";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Section } from "@/components/lifeos/section";
import { formatDate, formatMonth, formatMonthShort } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import type { FinanceInsights } from "@/server/services/finance-insights";
import { loadFinanceInsightsAction } from "./insights-actions";

type State =
  | { status: "loading" }
  | { status: "ready"; data: FinanceInsights }
  | { status: "error" };

/**
 * Monthly net worth and investment trends plus spending by account. Uses a
 * range-scoped read so it can live inside the existing analytics finance tab
 * without changing the shared analytics payload.
 */
export function FinanceInsightsSection({
  start,
  end,
  rangeLabel,
}: {
  start: string;
  end: string;
  rangeLabel: string;
}) {
  const [state, setState] = React.useState<State>({ status: "loading" });

  React.useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    loadFinanceInsightsAction(start, end)
      .then((data) => {
        if (!cancelled) setState({ status: "ready", data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  if (state.status === "loading") {
    return (
      <Section title="Net worth and investments" description="Balances, holdings and spending by account.">
        <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
          <ChartFrame title="Net worth trend" takeaway="Loading…">
            <ChartSkeleton className="h-[250px] w-full" />
          </ChartFrame>
          <ChartFrame title="Investments" takeaway="Loading…">
            <ChartSkeleton className="h-[250px] w-full" />
          </ChartFrame>
          <ChartFrame title="Spending by account" takeaway="Loading…">
            <ChartSkeleton className="h-[220px] w-full" />
          </ChartFrame>
        </div>
      </Section>
    );
  }

  if (state.status === "error") {
    return (
      <Section title="Net worth and investments" description="Balances, holdings and spending by account.">
        <p className="text-[13px] text-text-muted">Could not load net worth insights.</p>
      </Section>
    );
  }

  const { netWorthTrend, investmentTrend, spendingByAccount, totalSpendingPaise } = state.data;
  const lastNetWorth = netWorthTrend[netWorthTrend.length - 1];
  const firstNetWorth = netWorthTrend[0];
  const hasNetWorth = netWorthTrend.some(
    (point) =>
      point.netWorthPaise !== 0 ||
      point.inAccountsPaise !== 0 ||
      point.heldForOthersPaise !== 0 ||
      point.investmentsPaise !== 0 ||
      point.liabilitiesPaise !== 0,
  );
  const netWorthChange =
    lastNetWorth && firstNetWorth ? lastNetWorth.netWorthPaise - firstNetWorth.netWorthPaise : 0;
  const netWorthTakeaway = lastNetWorth
    ? `Net worth ${formatINR(lastNetWorth.netWorthPaise)} as of ${formatDate(lastNetWorth.asOf)}${
        firstNetWorth && firstNetWorth.month !== lastNetWorth.month
          ? `, ${netWorthChange >= 0 ? "up" : "down"} ${formatINR(Math.abs(netWorthChange))} since ${formatMonthShort(firstNetWorth.month)}`
          : ""
      }.`
    : "No balances or investments yet.";

  const lastInvestment = investmentTrend[investmentTrend.length - 1];
  const hasInvestments = investmentTrend.some(
    (point) => point.investedPaise !== 0 || point.valuePaise !== 0,
  );
  const investmentTakeaway = lastInvestment
    ? `Value ${formatINR(lastInvestment.valuePaise)} against ${formatINR(lastInvestment.investedPaise)} invested.`
    : "No investments yet.";

  const spendingTakeaway =
    spendingByAccount.length > 0
      ? `${formatINR(totalSpendingPaise)} across ${spendingByAccount.length} ${
          spendingByAccount.length === 1 ? "account" : "accounts"
        } in ${rangeLabel}.`
      : `No expenses logged in ${rangeLabel}.`;
  const maxSpend = Math.max(1, ...spendingByAccount.map((row) => row.totalPaise));
  const spendingSummary = `Spending by account: ${spendingByAccount
    .map((row) => `${row.name} ${formatINR(row.totalPaise)}`)
    .join(", ")}.`;

  return (
    <Section title="Net worth and investments" description="Balances, holdings and spending by account.">
      <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
        <ChartFrame title="Net worth trend" takeaway={netWorthTakeaway}>
          {hasNetWorth ? (
            <LineTrendChart
              data={netWorthTrend.map((point) => ({
                label: formatMonthShort(point.month),
                full: formatMonth(point.month),
                netWorth: point.netWorthPaise,
              }))}
              series={[
                { key: "netWorth", name: "Net worth", color: entityColors.netWorth },
              ]}
              format="inr"
              height={250}
              ariaLabel="Net worth trend line chart"
            />
          ) : (
            <ChartEmpty
              message={`No balances or investments yet.`}
              action={
                <Link
                  href="/finance"
                  className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent-text hover:underline md:min-h-0"
                >
                  Open finance
                </Link>
              }
            />
          )}
        </ChartFrame>

        <ChartFrame title="Investments" takeaway={investmentTakeaway}>
          {hasInvestments ? (
            <div>
              <ChartLegend
                items={[
                  { label: "Value", color: entityColors.netWorth },
                  { label: "Invested", color: "var(--text-muted)" },
                ]}
              />
              <LineTrendChart
                data={investmentTrend.map((point) => ({
                  label: formatMonthShort(point.month),
                  full: formatMonth(point.month),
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
                height={250}
                ariaLabel="Investment value and invested amount over time"
              />
            </div>
          ) : (
            <ChartEmpty
              message="No investments yet."
              action={
                <Link
                  href="/finance/investments"
                  className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent-text hover:underline md:min-h-0"
                >
                  Add investment
                </Link>
              }
            />
          )}
        </ChartFrame>

        <ChartFrame title="Spending by account" takeaway={spendingTakeaway}>
          {spendingByAccount.length > 0 ? (
            <div>
              <ul className="space-y-3.5">
                {spendingByAccount.map((row) => (
                  <li key={row.accountId ?? "no-account"} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-3 text-[13px]">
                      <span className="min-w-0 truncate text-text">{row.name}</span>
                      <span className="shrink-0 tabular-nums text-text">
                        {formatINR(row.totalPaise)}
                      </span>
                    </div>
                    <ProgressBar
                      value={row.totalPaise}
                      max={maxSpend}
                      hideLabel
                      label={`${row.name} spending`}
                      color="var(--accent)"
                      size="thin"
                      className="mt-1.5"
                    />
                  </li>
                ))}
              </ul>
              <p className="sr-only">{spendingSummary}</p>
            </div>
          ) : (
            <ChartEmpty
              message={`No expenses logged in ${rangeLabel}.`}
              action={
                <Link
                  href="/finance/transactions?new=1"
                  className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent-text hover:underline md:min-h-0"
                >
                  Add a transaction
                </Link>
              }
            />
          )}
        </ChartFrame>
      </div>
    </Section>
  );
}
