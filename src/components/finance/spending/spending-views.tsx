import Link from "next/link";
import { ArrowRight, Receipt, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { ResponsiveMoney } from "@/components/finance/money-value";
import {
  addDays,
  formatDayMonth,
  formatDayMonthWithWeekday,
  formatMonth,
  formatWeekday,
} from "@/lib/dates";
import { formatPercent } from "@/lib/format";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import type {
  SpendingDay,
  SpendingMonth,
  SpendingWeek,
} from "@/server/services/spending";
import { spendingHref } from "./links";
import { SpendingBarChart, type SpendingBarDatum } from "./spending-bar-chart";
import { SpendingCategoryBreakdown } from "./spending-category-breakdown";
import { SpendingExpenseList } from "./spending-expense-list";
import { SpendingMonthHeatmap } from "./spending-month-heatmap";

const ADD_EXPENSE_HREF = "/finance/transactions?new=1";

function changeCopy(current: number, previous: number, comparison: string): string {
  if (previous === 0) {
    if (current === 0) return `Nothing vs ${comparison}`;
    return `${formatINR(current - previous, { signed: true })} vs ${comparison}`;
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  return `${pct > 0 ? "+" : ""}${pct}% vs ${comparison}`;
}

function spendTone(
  current: number,
  previous: number,
): "positive" | "negative" | "muted" {
  if (current === 0 && previous === 0) return "muted";
  return current <= previous ? "positive" : "negative";
}

function addButton() {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={ADD_EXPENSE_HREF}>Add expense</Link>
    </Button>
  );
}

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

function expenseCountLabel(count: number): string {
  return `${count} expense${count === 1 ? "" : "s"}`;
}

export function SpendingDayView({
  data,
  today,
  account,
  category,
}: {
  data: SpendingDay;
  today: string;
  account: string;
  category: string;
}) {
  const hasDaySpending = data.count > 0 && data.totalPaise > 0;
  const hasSeriesSpending = data.series.some((day) => day.totalPaise > 0);
  const lastIndex = data.series.length - 1;
  const seriesData: SpendingBarDatum[] = data.series.map((day, index) => {
    const showLabel =
      index === 0 || index === lastIndex || (index % 7 === 0 && index < lastIndex - 1);
    return {
      date: day.date,
      label: showLabel ? String(Number(day.date.slice(8))) : "",
      fullLabel: formatDayMonthWithWeekday(day.date),
      value: day.totalPaise,
      highlight: day.date === today,
      href: spendingHref({ view: "day", date: day.date, account, category }),
    };
  });

  return (
    <div>
      {!hasDaySpending && !hasSeriesSpending ? (
        <EmptyState
          icon={Receipt}
          title="No spending on this day"
          action={addButton()}
        />
      ) : (
        <>
          {hasDaySpending ? (
            <div className="mb-8 grid grid-cols-1 gap-x-6 gap-y-6 @min-[480px]:grid-cols-2">
              <StatTile
                label="Spent"
                value={<ResponsiveMoney paise={data.totalPaise} />}
                delta={changeCopy(data.totalPaise, data.previousDayTotalPaise, "previous day")}
                deltaTone={spendTone(data.totalPaise, data.previousDayTotalPaise)}
                hint={expenseCountLabel(data.count)}
              />
              <StatTile
                label="Previous day"
                value={<ResponsiveMoney paise={data.previousDayTotalPaise} />}
                hint={formatDayMonthWithWeekday(addDays(data.date, -1))}
              />
            </div>
          ) : null}

          {hasSeriesSpending ? (
            <Section title="Last 30 days" description="Tap a bar to open that day.">
              <SpendingBarChart
                data={seriesData}
                ariaLabel="Daily spending over the last 30 days"
              />
            </Section>
          ) : null}

          {hasDaySpending ? (
            <Section
              title="Expenses"
              description={`${expenseCountLabel(data.count)} on ${formatDayMonth(data.date)}.`}
            >
              <SpendingExpenseList rows={data.transactions} />
            </Section>
          ) : (
            <EmptyState
          icon={Receipt}
          title="No spending on this day"
          action={addButton()}
        />
          )}
        </>
      )}
    </div>
  );
}

export function SpendingWeekView({
  data,
  today,
  account,
  category,
}: {
  data: SpendingWeek;
  today: string;
  account: string;
  category: string;
}) {
  const hasSpending = data.totalPaise > 0 && data.count > 0;
  if (!hasSpending) {
    return <EmptyState icon={Receipt} title="No spending this week" action={addButton()} />;
  }
  const previousWeekLabel = data.comparison.sameDays ? "same days last week" : "last week";
  const previousWeekRange =
    data.comparison.previousStart === data.comparison.previousEnd
      ? formatDayMonth(data.comparison.previousStart)
      : `${formatDayMonth(data.comparison.previousStart)} – ${formatDayMonth(data.comparison.previousEnd)}`;

  const barData: SpendingBarDatum[] = data.days.map((day) => ({
    date: day.date,
    label: formatWeekday(day.date, "short"),
    fullLabel: formatDayMonthWithWeekday(day.date),
    value: day.totalPaise,
    highlight: day.date === today,
    href: spendingHref({ view: "day", date: day.date, account, category }),
  }));

  return (
    <div>
      <div className="mb-8 grid grid-cols-1 gap-x-6 gap-y-6 @min-[480px]:grid-cols-2">
        <StatTile
          label="Spent"
          value={<ResponsiveMoney paise={data.totalPaise} />}
          delta={changeCopy(data.totalPaise, data.previousWeekTotalPaise, previousWeekLabel)}
          deltaTone={spendTone(data.totalPaise, data.previousWeekTotalPaise)}
          hint={expenseCountLabel(data.count)}
        />
        <StatTile
          label="Last week"
          value={<ResponsiveMoney paise={data.previousWeekTotalPaise} />}
          hint={previousWeekRange}
        />
      </div>

      <Section title="Daily spend" description="Mon–Sun. Tap a day to open it.">
        <SpendingBarChart data={barData} ariaLabel="Daily spending for this week" />
      </Section>

      <Section title="By category" description="Share of this week's spending.">
        <SpendingCategoryBreakdown rows={data.categories} totalPaise={data.totalPaise} />
      </Section>

      <Section title="Top expenses" description="Biggest five this week.">
        <SpendingExpenseList rows={data.topExpenses} showDate />
      </Section>
    </div>
  );
}

export function SpendingMonthView({
  data,
  today,
  account,
  category,
}: {
  data: SpendingMonth;
  today: string;
  account: string;
  category: string;
}) {
  const hasSpending = data.totalPaise > 0 && data.count > 0;
  if (!hasSpending) {
    return <EmptyState icon={Receipt} title="No spending this month" action={addButton()} />;
  }
  const previousMonthLabel = data.comparison.sameDays ? "same days last month" : "last month";

  const maxWeek = Math.max(1, ...data.weeks.map((week) => week.totalPaise));
  const budget = data.budget;
  const budgetPct = budget.limitPaise > 0 ? (budget.spentPaise / budget.limitPaise) * 100 : 0;
  const budgetOver = budget.spentPaise > budget.limitPaise;
  const budgetWarning = !budgetOver && budgetPct >= 80;
  const budgetColor = budgetOver
    ? "var(--danger)"
    : budgetWarning
      ? "var(--warning)"
      : "var(--accent)";

  return (
    <div>
      <div className="mb-8 grid grid-cols-1 gap-x-6 gap-y-6 @min-[480px]:grid-cols-2">
        <StatTile
          label="Spent"
          value={<ResponsiveMoney paise={data.totalPaise} />}
          delta={changeCopy(data.totalPaise, data.previousMonthTotalPaise, previousMonthLabel)}
          deltaTone={spendTone(data.totalPaise, data.previousMonthTotalPaise)}
          hint={expenseCountLabel(data.count)}
        />
        <StatTile
          label="Average per day"
          value={<ResponsiveMoney paise={data.averagePerDayPaise} />}
          hint={
            data.elapsedDays > 0
              ? `Across ${data.elapsedDays} day${data.elapsedDays === 1 ? "" : "s"}`
              : "Month hasn't started"
          }
        />
      </div>

      <Section title="Daily spend" description="Tap a day to open it.">
        <SpendingMonthHeatmap
          days={data.days}
          month={data.month}
          today={today}
          account={account}
          category={category}
        />
      </Section>

      <Section title="By week" description={`Weekly totals in ${formatMonth(data.month)}.`}>
        <ul className="space-y-3">
          {data.weeks.map((week) => (
            <li key={week.weekStart}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate text-text">
                  {formatDayMonth(week.start)} – {formatDayMonth(week.end)}
                </span>
                <span className="shrink-0 tabular-nums text-text">
                  {formatINR(week.totalPaise)}
                </span>
              </div>
              <ProgressBar
                className="mt-1.5"
                value={week.totalPaise}
                max={maxWeek}
                hideLabel
                label={`Week of ${formatDayMonth(week.start)} spending`}
                size="thin"
                color="var(--accent)"
              />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="By category" description="Share of this month's spending.">
        <SpendingCategoryBreakdown rows={data.categories} totalPaise={data.totalPaise} />
      </Section>

      <Section
        title="Budget used"
        description="Overall monthly budget across all categories."
        action={sectionLink(`/finance/budgets?month=${data.month}`, "Budgets")}
      >
        {budget.limitPaise === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No budgets set for this month."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={`/finance/budgets?month=${data.month}`}>Set budgets</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-2">
            <ProgressBar
              value={budget.spentPaise}
              max={budget.limitPaise}
              label="Budget used"
              valueLabel={`${formatINR(budget.spentPaise)} / ${formatINR(budget.limitPaise)}`}
              color={budgetColor}
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[12px] tabular-nums">
              <span
                className={cn(
                  budgetOver
                    ? "text-danger"
                    : budgetWarning
                      ? "text-warning"
                      : "text-text-muted",
                )}
              >
                {budgetOver
                  ? `Over by ${formatINR(-budget.remainingPaise)}`
                  : `${formatINR(budget.remainingPaise)} left`}
              </span>
              <span
                className={cn(
                  budgetOver
                    ? "text-danger"
                    : budgetWarning
                      ? "text-warning"
                      : "text-text-muted",
                )}
              >
                {formatPercent(budgetPct)} used
              </span>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}
