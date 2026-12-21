import Link from "next/link";
import { Wallet } from "lucide-react";
import { ChartEmpty, ChartFrame } from "@/components/charts/chart-frame";
import { BudgetBulletList } from "@/components/charts/budget-bullet";
import { entityColors } from "@/components/charts/entity-colors";
import {
  CashflowBarChart,
  CategoryDonutChart,
  LineTrendChart,
  NetWorthChart,
} from "@/components/charts/lazy";
import { DataTable } from "@/components/lifeos/data-table";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { FinanceInsightsSection } from "@/components/finance/networth/finance-insights-section";
import { CategoryIcon } from "@/components/finance/category-icon";
import { formatDate, formatMonth } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import type { AnalyticsPageData, FinanceAnalytics } from "@/server/services/analytics";
import { NOT_ENOUGH_DATA, deltaText, savingsRateDelta } from "./shared";

type CategoryRow = FinanceAnalytics["categories"]["rows"][number];

export function FinanceTab({ data }: { data: AnalyticsPageData }) {
  const { range, finance } = data;
  if (!finance) return null;
  const { tiles, cashflow, netWorth, categories, budgets, savingsRate } = finance;
  const prev = range.previousShort;
  const compare = range.compare;

  const hasAnyFinance =
    tiles.incomePaise !== 0 ||
    tiles.expensePaise !== 0 ||
    categories.rows.length > 0 ||
    budgets.rows.length > 0 ||
    netWorth.points.some((point) => point.netWorthPaise !== 0 || point.savingsPaise !== 0) ||
    cashflow.points.some((point) => point.incomePaise > 0 || point.expensePaise > 0);
  if (!hasAnyFinance) {
    return (
      <div>
        <EmptyState
          icon={Wallet}
          title={`No transactions logged in ${range.label} yet.`}
          action={
            <Link
              href="/finance/transactions?new=1"
              className="text-[13px] font-medium text-accent-text hover:underline"
            >
              Add a transaction
            </Link>
          }
        />
        <FinanceInsightsSection
          start={range.start}
          end={range.end}
          rangeLabel={range.label}
        />
      </div>
    );
  }

  const incomeDelta = deltaText(tiles.incomePaise, tiles.previousIncomePaise, {
    kind: "inr",
    compare,
    previousShort: prev,
  });
  const expenseDelta = deltaText(tiles.expensePaise, tiles.previousExpensePaise, {
    kind: "inr",
    compare,
    previousShort: prev,
    lowerIsBetter: true,
  });
  const netDelta = deltaText(tiles.netPaise, tiles.previousNetPaise, {
    kind: "inr",
    compare,
    previousShort: prev,
  });
  const rateDelta = savingsRateDelta(tiles.savingsRate, tiles.previousSavingsRate, compare, prev);

  const net = tiles.incomePaise - tiles.expensePaise;
  const bucketLabel =
    cashflow.bucket === "month" ? "Monthly" : cashflow.bucket === "week" ? "Weekly" : "Daily";
  const cashflowTakeaway = `${bucketLabel}: ${formatINR(tiles.incomePaise)} in, ${formatINR(tiles.expensePaise)} out — ${
    net >= 0 ? "kept" : "overspent by"
  } ${formatINR(Math.abs(net))}.`;
  const hasCashflow = cashflow.points.some(
    (point) => point.incomePaise > 0 || point.expensePaise > 0,
  );

  const lastNetWorth = netWorth.points[netWorth.points.length - 1];
  const netWorthPeriods = netWorth.points.filter(
    (point) => point.netWorthPaise !== 0 || point.savingsPaise !== 0,
  ).length;
  const hasNetWorth = netWorthPeriods >= 2;
  const netWorthTakeaway = lastNetWorth
    ? `Net saved ${formatINR(lastNetWorth.netWorthPaise)} and ${formatINR(lastNetWorth.savingsPaise)} moved into savings goals by ${formatDate(range.end)}.`
    : "No income, expenses or savings entries yet.";

  const topCategory = categories.rows[0];
  const donutTakeaway =
    topCategory && categories.totalPaise > 0
      ? `${topCategory.name} is the biggest expense at ${formatPercent((topCategory.total / categories.totalPaise) * 100)} of spending.`
      : `No expenses logged in ${range.label}.`;
  const donutData = categories.rows.map((row) => ({
    categoryId: row.categoryId,
    name: row.name,
    color: row.color,
    icon: row.icon,
    total: row.total,
  }));

  const overCount = budgets.rows.filter((row) => row.status === "over").length;
  const budgetMonthLabel = formatMonth(budgets.month);
  const budgetTakeaway =
    budgets.rows.length > 0
      ? `${formatINR(budgets.spentPaise)} of ${formatINR(budgets.limitPaise)} used across ${budgets.rows.length} budgets${
          overCount > 0 ? ` · ${overCount} over limit` : " · all within limits"
        }.`
      : `No budgets set for ${budgetMonthLabel}.`;

  const ratePoints = savingsRate.points;
  const nonNullRates = ratePoints
    .map((point) => point.rate)
    .filter((rate): rate is number => rate != null);
  const hasRateTrend = nonNullRates.length >= 2;
  const latestRate = nonNullRates.length > 0 ? nonNullRates[nonNullRates.length - 1] : null;
  const avgRate =
    nonNullRates.length > 0
      ? Math.round((nonNullRates.reduce((sum, rate) => sum + rate, 0) / nonNullRates.length) * 10) /
        10
      : null;
  const rateTakeaway =
    latestRate != null && avgRate != null
      ? `Latest ${formatPercent(latestRate)} · average ${formatPercent(avgRate)} across ${nonNullRates.length} ${nonNullRates.length === 1 ? "period" : "periods"} with income.`
      : `Log income in ${range.label} to chart the savings rate.`;

  return (
    <div>
      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4 md:mb-12">
        <StatTile
          label="Income"
          value={<ResponsiveMoney paise={tiles.incomePaise} />}
          delta={incomeDelta.text}
          deltaTone={incomeDelta.tone}
          hint={
            compare && tiles.previousIncomePaise > 0
              ? `${formatINR(tiles.previousIncomePaise)} in ${prev}`
              : range.label
          }
        />
        <StatTile
          label="Expense"
          value={<ResponsiveMoney paise={tiles.expensePaise} />}
          delta={expenseDelta.text}
          deltaTone={expenseDelta.tone}
          hint={
            compare && tiles.previousExpensePaise > 0
              ? `${formatINR(tiles.previousExpensePaise)} in ${prev}`
              : range.label
          }
        />
        <StatTile
          label="Net saved"
          value={<ResponsiveMoney paise={tiles.netPaise} />}
          delta={netDelta.text}
          deltaTone={netDelta.tone}
          hint={
            compare && tiles.previousNetPaise > 0
              ? `${formatINR(tiles.previousNetPaise)} in ${prev}`
              : range.label
          }
        />
        <StatTile
          label="Savings rate"
          value={tiles.savingsRate == null ? "—" : formatPercent(tiles.savingsRate)}
          delta={rateDelta.text}
          deltaTone={rateDelta.tone}
          hint={
            tiles.savingsRate == null ? "No income logged" : `${formatINR(tiles.netPaise)} kept`
          }
        />
      </div>

      <Section title="Cash flow" description="Money in and out.">
        <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
          <ChartFrame title="Income vs expense" takeaway={cashflowTakeaway}>
            {hasCashflow ? (
              <CashflowBarChart data={cashflow.points} height={250} />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/finance"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Add a transaction
                  </Link>
                }
              />
            )}
          </ChartFrame>

          <ChartFrame title="Category donut" takeaway={donutTakeaway}>
            {donutData.length > 0 ? (
              <CategoryDonutChart data={donutData} />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/finance"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Add a transaction
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
      </Section>

      <Section title="Wealth" description="Net saved and savings rate.">
        <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
          <ChartFrame title="Net worth and savings" takeaway={netWorthTakeaway}>
            {hasNetWorth ? (
              <NetWorthChart data={netWorth.points} height={250} />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/finance"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Open finance
                  </Link>
                }
              />
            )}
          </ChartFrame>

          <ChartFrame title="Savings rate trend" takeaway={rateTakeaway}>
            {hasRateTrend ? (
              <LineTrendChart
                data={ratePoints.map((point) => ({
                  label: point.label,
                  full: point.full,
                  rate: point.rate,
                }))}
                series={[{ key: "rate", name: "Savings rate", color: entityColors.savingsRate }]}
                format="percent"
                height={220}
              />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/finance"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Open finance
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
        {hasRateTrend ? (
          <p className="mt-3 text-[11px] text-text-muted">Periods without income are left blank.</p>
        ) : null}
      </Section>

      <Section title="Spending" description="Top categories and budgets.">
        <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
          <ChartFrame
            title="Top categories"
            takeaway={
              categories.rows.length > 0
                ? `${categories.rows.length} ${categories.rows.length === 1 ? "category" : "categories"} with spending in ${range.label}.`
                : `No expenses logged in ${range.label}.`
            }
          >
            {categories.rows.length > 0 ? (
              <DataTable<CategoryRow>
                ariaLabel="Top spending categories"
                rows={categories.rows.slice(0, 8)}
                getRowKey={(row) => row.categoryId ?? row.name}
                emptyLabel={`No expenses logged in ${range.label}.`}
                columns={[
                  {
                    key: "category",
                    header: "Category",
                    render: (row) => (
                      <span className="flex min-w-0 items-center gap-2">
                        <CategoryIcon
                          name={row.name}
                          icon={row.icon}
                          color={row.color}
                          size="xs"
                        />
                        <span className="truncate text-text">{row.name}</span>
                      </span>
                    ),
                  },
                  {
                    key: "amount",
                    header: "Spent",
                    align: "right",
                    render: (row) => formatINR(row.total),
                  },
                  {
                    key: "share",
                    header: "Share",
                    align: "right",
                    render: (row) =>
                      categories.totalPaise > 0
                        ? formatPercent((row.total / categories.totalPaise) * 100)
                        : "—",
                  },
                ]}
              />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/finance"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Add a transaction
                  </Link>
                }
              />
            )}
          </ChartFrame>

          <ChartFrame
            title={`Budget vs actual · ${budgetMonthLabel}`}
            takeaway={budgetTakeaway}
            action={
              <Link
                href={`/finance/budgets?month=${budgets.month}`}
                className="font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
              >
                Manage budgets
              </Link>
            }
          >
            {budgets.rows.length > 0 ? (
              <BudgetBulletList rows={budgets.rows} />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href={`/finance/budgets?month=${budgets.month}`}
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Set budgets
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
      </Section>

      <FinanceInsightsSection
        start={range.start}
        end={range.end}
        rangeLabel={range.label}
      />
    </div>
  );
}
