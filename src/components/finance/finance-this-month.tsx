import Link from "next/link";
import { ArrowRight, Wallet } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Button } from "@/components/ui/button";
import { addMonthsToMonth, formatMonth, todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { getMonthSummary } from "@/server/services/finance";
import { getNetWorthHistoryStart, getNetWorthSeries } from "@/server/services/networth";
import { getAppSettings } from "@/server/settings";
import { deltaCopy, hasNetWorthBaseline, netWorthDeltaCopy, netWorthDeltaTone } from "./utils";
import { ResponsiveMoney } from "./money-value";

export async function FinanceThisMonthSection() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const month = today.slice(0, 7);
  const [currentTotals, previousTotals, netWorthSeries, netWorthHistoryStart] =
    await Promise.all([
      getMonthSummary(month),
      getMonthSummary(addMonthsToMonth(month, -1)),
      getNetWorthSeries(2, today),
      getNetWorthHistoryStart(),
    ]);

  const incomeDelta = currentTotals.income - previousTotals.income;
  const expenseDelta = currentTotals.expense - previousTotals.expense;
  const currentNetWorth = netWorthSeries[netWorthSeries.length - 1];
  const previousNetWorth = netWorthSeries[0];
  const netWorthChange =
    currentNetWorth && previousNetWorth
      ? currentNetWorth.netWorthPaise - previousNetWorth.netWorthPaise
      : 0;
  const hasNetWorthHistory = hasNetWorthBaseline(netWorthHistoryStart, today);
  const netWorthDeltaText = netWorthDeltaCopy(netWorthChange, hasNetWorthHistory);
  const netWorthDeltaToneClass =
    netWorthDeltaTone(netWorthChange, hasNetWorthHistory) === "positive"
      ? "text-success"
      : netWorthDeltaTone(netWorthChange, hasNetWorthHistory) === "negative"
        ? "text-danger"
        : "text-text-muted";

  return (
    <Section
      title="Finance"
      description={`Income and spending in ${formatMonth(month)}.`}
      action={
        <Link
          href="/finance"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
        >
          Open finance
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      }
    >
      {currentNetWorth ? (
        <Link
          href="/finance"
          data-testid="dashboard-net-worth"
          data-net-worth-paise={currentNetWorth.netWorthPaise}
          className="group mb-5 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-md pr-1 text-[13px] transition-colors duration-150 ease-out hover:bg-bg-subtle"
        >
          <span className="text-text-muted">Net worth</span>
          <span className="font-semibold tabular-nums text-text">
            <ResponsiveMoney paise={currentNetWorth.netWorthPaise} />
          </span>
          <span className={`text-[12px] tabular-nums ${netWorthDeltaToneClass}`}>
            {netWorthDeltaText}
          </span>
          <ArrowRight
            className="ml-auto h-3.5 w-3.5 shrink-0 text-text-muted transition-colors duration-150 ease-out group-hover:text-text"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </Link>
      ) : null}
      {currentTotals.txCount === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No transactions this month."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/finance">Open finance</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-3">
          <StatTile
            label="Income"
            value={<ResponsiveMoney paise={currentTotals.income} />}
            delta={deltaCopy(currentTotals.income, previousTotals.income, formatINR)}
            deltaTone={incomeDelta >= 0 ? "positive" : "negative"}
          />
          <StatTile
            label="Spent"
            value={<ResponsiveMoney paise={currentTotals.expense} />}
            delta={deltaCopy(currentTotals.expense, previousTotals.expense, formatINR)}
            deltaTone={expenseDelta <= 0 ? "positive" : "negative"}
          />
          <StatTile
            label="Net saved"
            value={<ResponsiveMoney paise={currentTotals.net} />}
            hint={
              currentTotals.savingsRate === null
                ? "No income logged this month"
                : `${formatPercent(currentTotals.savingsRate)} of income saved`
            }
          />
        </div>
      )}
    </Section>
  );
}
