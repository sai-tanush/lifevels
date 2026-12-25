import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Receipt, Wallet } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { FinanceNav } from "@/components/finance/finance-nav";
import { MonthSwitcher } from "@/components/finance/month-switcher";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { CategoryDonutChart, IncomeExpenseChart } from "@/components/finance/charts";
import { CategoryIcon } from "@/components/finance/category-icon";
import { Sparkline } from "@/components/charts/sparkline";
import { entityColors } from "@/components/charts/entity-colors";
import { Button } from "@/components/ui/button";
import { currentMonth, formatMonth, todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { getFinanceOverview, materializeRecurring } from "@/server/services/finance";
import { getNetWorthHistoryStart, getNetWorthSeries } from "@/server/services/networth";
import { getAppSettings } from "@/server/settings";
import { PageTour } from "@/components/onboarding/tours/page-tour";
import { NetWorthSummary } from "@/components/finance/networth/networth-summary";
import { cn } from "@/lib/utils";
import {
  deltaCopy as deltaText,
  groupTransactionsByDate,
  hasNetWorthBaseline,
  isISOMonth,
} from "@/components/finance/utils";

export const metadata: Metadata = { title: "Finance" };

const getOverviewNetWorthSeries = cache((today: string) => getNetWorthSeries(12, today));

function sectionLink(href: string, label: string) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
    >
      {label}
      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const params = await searchParams;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const current = currentMonth(timezone);
  const month = isISOMonth(params.month) ? params.month : current;

  await materializeRecurring(today);
  const [overview, netWorthSeries, netWorthHistoryStart] = await Promise.all([
    getFinanceOverview(month),
    getOverviewNetWorthSeries(today),
    getNetWorthHistoryStart(),
  ]);
  const netWorth = netWorthSeries[netWorthSeries.length - 1];
  const hasNetWorthHistory = hasNetWorthBaseline(netWorthHistoryStart, today);
  const { summary, previous, monthlyTotals, categoryBreakdown, budgetHealth, recentTransactions } =
    overview;

  const incomeDiff = summary.income - previous.income;
  const expenseDiff = summary.expense - previous.expense;
  const netDiff = summary.net - previous.net;
  const savingsRateDiff =
    summary.savingsRate !== null && previous.savingsRate !== null
      ? Math.round(summary.savingsRate - previous.savingsRate)
      : null;

  const hasAnything = monthlyTotals.some((row) => row.income > 0 || row.expense > 0);
  const topCategory = categoryBreakdown[0];
  const donutTakeaway = topCategory
    ? `${topCategory.name} is the biggest expense at ${formatPercent((topCategory.total / Math.max(1, summary.expense)) * 100)} of the month.`
    : "No expenses logged for this month yet.";
  const barTakeaway =
    summary.income === 0 && summary.expense === 0
      ? "Nothing logged this month yet."
      : summary.net >= 0
        ? `Kept ${formatINR(summary.net)} of ${formatINR(summary.income)} income.`
        : `Spent ${formatINR(-summary.net)} more than came in.`;

  const recentMonths = monthlyTotals.slice(-6);
  const incomeSpark = recentMonths.map((row) => row.income);
  const expenseSpark = recentMonths.map((row) => row.expense);
  const netSpark = recentMonths.map((row) => row.net);
  const rateSpark = recentMonths.map((row) =>
    row.income > 0 ? Math.round((row.net / row.income) * 1000) / 10 : 0,
  );

  const topBudgets = budgetHealth.slice(0, 5);
  const addHref = `/finance/transactions?month=${month}&new=1`;
  const recentGroups = groupTransactionsByDate(recentTransactions, today);
  const isEmpty =
    summary.txCount === 0 &&
    !hasAnything &&
    categoryBreakdown.length === 0 &&
    budgetHealth.length === 0 &&
    recentTransactions.length === 0;

  return (
    <Page className="@container">
      <PageTour tourId="finance" />
      <PageHeader
        icon={Wallet}
        title="Finance"
        className="max-md:[&>div:first-child]:flex-nowrap max-md:[&>div:first-child]:gap-x-4 max-md:[&>div:first-child>div:last-child]:mt-7"
        description="Money in, money out."
        actions={
          isEmpty ? undefined : (
            <Button asChild variant="outline" size="sm" className="h-11 lg:h-9">
              <Link href={addHref}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add transaction</span>
              </Link>
            </Button>
          )
        }
      />
      <FinanceNav />

      <div className="mb-8 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <MonthSwitcher month={month} currentMonth={current} basePath="/finance" />
        {summary.txCount > 0 ? (
          <p className="whitespace-nowrap text-[12px] tabular-nums text-text-muted">
            {summary.txCount} transaction{summary.txCount === 1 ? "" : "s"}
            <span className="hidden md:inline"> in {formatMonth(month)}</span>
          </p>
        ) : null}
      </div>

      <div data-tour="finance-networth">
        <NetWorthSummary
          netWorth={netWorth}
          series={netWorthSeries}
          hasHistory={hasNetWorthHistory}
        />
      </div>

      {isEmpty ? (
        <EmptyState
          icon={Wallet}
          title="No transactions yet."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href={addHref}>Add transaction</Link>
            </Button>
          }
        />
      ) : (
        <>
        <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4" data-tour="finance-stats">
          <StatTile
            label="Income"
            value={<ResponsiveMoney paise={summary.income} />}
            delta={deltaText(summary.income, previous.income, formatINR)}
            deltaTone={incomeDiff >= 0 ? "positive" : "negative"}
            sparkline={<Sparkline values={incomeSpark} color={entityColors.income} area />}
          />
          <StatTile
            label="Expense"
            value={<ResponsiveMoney paise={summary.expense} />}
            delta={deltaText(summary.expense, previous.expense, formatINR)}
            deltaTone={expenseDiff <= 0 ? "positive" : "negative"}
            sparkline={<Sparkline values={expenseSpark} color={entityColors.expense} area />}
          />
          <StatTile
            label="Net saved"
            value={<ResponsiveMoney paise={summary.net} />}
            delta={deltaText(summary.net, previous.net, formatINR)}
            deltaTone={netDiff >= 0 ? "positive" : "negative"}
            sparkline={<Sparkline values={netSpark} color={entityColors.netSaved} area />}
          />
          <StatTile
            label="Savings rate"
            value={summary.savingsRate === null ? "—" : formatPercent(summary.savingsRate)}
            delta={
              savingsRateDiff === null
                ? previous.savingsRate === null
                  ? "No income last month"
                  : "Same as last month"
                : `${savingsRateDiff > 0 ? "+" : ""}${savingsRateDiff} pp vs last month`
            }
            deltaTone={
              savingsRateDiff === null ? "muted" : savingsRateDiff >= 0 ? "positive" : "negative"
            }
            hint={summary.savingsRate === null ? "Log income to see a rate" : undefined}
            sparkline={<Sparkline values={rateSpark} color={entityColors.savingsRate} area />}
          />
        </div>

        <Section title="Income vs expense" description={barTakeaway}>
          {hasAnything ? (
            <IncomeExpenseChart data={monthlyTotals} />
          ) : (
            <EmptyState
              icon={Receipt}
              title="No transactions in the last six months."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href={addHref}>Add transaction</Link>
                </Button>
              }
            />
          )}
        </Section>

        <Section title="Expense by category" description={donutTakeaway}>
          {categoryBreakdown.length > 0 ? (
            <CategoryDonutChart data={categoryBreakdown} />
          ) : (
            <EmptyState
              icon={Receipt}
              title={`No expenses logged for ${formatMonth(month)}.`}
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href={addHref}>Log an expense</Link>
                </Button>
              }
            />
          )}
        </Section>

        <div data-tour="finance-budgets">
        <Section
          title="Budget health"
          description={
            budgetHealth.length > 5
              ? `Top 5 by % used of ${budgetHealth.length} budgets.`
              : budgetHealth.length > 0
                ? "Spending against monthly limits."
                : "Set monthly limits per category."
          }
          action={sectionLink(`/finance/budgets?month=${month}`, "All budgets")}
        >
          {budgetHealth.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No budgets set for this month."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href={`/finance/budgets?month=${month}`}>Set budgets</Link>
                </Button>
              }
            />
          ) : (
            <ul className="space-y-4">
              {topBudgets.map((row) => {
                const left = Math.max(0, row.limitPaise - row.spentPaise);
                const over = Math.max(0, row.spentPaise - row.limitPaise);
                return (
                  <li key={row.budgetId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2 text-[14px] text-text">
                        <CategoryIcon
                          name={row.name}
                          icon={row.icon}
                          color={row.color}
                          size="sm"
                        />
                        <span className="truncate">{row.name}</span>
                      </span>
                      <span className="flex shrink-0 items-baseline gap-2 text-[12px] tabular-nums">
                        <span className="text-text">
                          {formatINR(row.spentPaise)} / {formatINR(row.limitPaise)}
                        </span>
                        <span
                          className={
                            row.status === "over"
                              ? "text-danger"
                              : row.status === "warning"
                                ? "text-warning"
                                : "text-text-muted"
                          }
                        >
                          {formatPercent(row.pct)}
                        </span>
                      </span>
                    </div>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
                      <ProgressBar
                        value={Math.min(row.spentPaise, row.limitPaise)}
                        max={row.limitPaise}
                        hideLabel
                        label={`${row.name} budget`}
                        color={
                          row.status === "over"
                            ? "var(--danger)"
                            : row.status === "warning"
                              ? "var(--warning)"
                              : "var(--accent)"
                        }
                      />
                      <span
                        className={cn(
                          "whitespace-nowrap text-right text-[12px] tabular-nums",
                          row.status === "over"
                            ? "text-danger"
                            : row.status === "warning"
                              ? "text-warning"
                              : "text-text-muted",
                        )}
                      >
                        {row.status === "over"
                          ? `Over by ${formatINR(over)}`
                          : left === 0
                            ? "Limit reached"
                            : `${formatINR(left)} left`}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
        </div>

        <Section
          title="Recent transactions"
          description={`Newest in ${formatMonth(month)}.`}
          action={sectionLink(`/finance/transactions?month=${month}`, "View all")}
        >
          {recentTransactions.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title={`No transactions logged for ${formatMonth(month)}.`}
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href={addHref}>Add transaction</Link>
                </Button>
              }
            />
          ) : (
            <div className="-mx-2 space-y-5">
              {recentGroups.map((group) => (
                <div key={group.date}>
                  <h3 className="mb-1 px-2 text-[12px] font-medium text-text-muted">{group.label}</h3>
                  <ul className="divide-y divide-border/70 border-t border-border">
                    {group.rows.map((tx) => {
                      return (
                        <li
                          key={tx.id}
                          className="flex items-center gap-3 rounded-md px-2 py-2.5 transition-colors duration-150 ease-out hover:bg-bg-subtle"
                        >
                          <CategoryIcon
                            name={tx.categoryName}
                            icon={tx.categoryIcon}
                            color={tx.categoryColor}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] text-text">
                              {tx.note || tx.categoryName || "Untitled"}
                            </p>
                            <p className="truncate text-[12px] text-text-muted">
                              {[tx.categoryName, tx.account].filter(Boolean).join(" · ") || "—"}
                            </p>
                          </div>
                          <span
                            className={
                              tx.type === "income"
                                ? "shrink-0 text-[13px] font-medium tabular-nums text-success"
                                : "shrink-0 text-[13px] font-medium tabular-nums text-text"
                            }
                          >
                            {tx.type === "income" ? "+" : "−"}
                            {formatINR(tx.amountPaise)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Section>
        </>
      )}
    </Page>
  );
}
