import type { Metadata } from "next";
import Link from "next/link";
import { and, count, eq, gte, lte, sql } from "drizzle-orm";
import { ArrowRight, LayoutDashboard, Swords, Wallet } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { StatTile } from "@/components/lifeos/stat-tile";
import { Button } from "@/components/ui/button";
import {
  addMonthsToMonth,
  formatDateWithWeekday,
  formatMonth,
  monthKeyPeriod,
  todayISO,
  yearProgress,
} from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { levelFromXp } from "@/lib/xp";
import { db } from "@/server/db/client";
import { quests, transactions, xpEvents } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { DashboardGoals } from "@/components/planning/dashboard-goals";
import { DashboardToday } from "@/components/planning/dashboard-today";
import { CalendarSection } from "@/components/platform/calendar-section";

export const metadata: Metadata = { title: "Dashboard" };

type MonthTotals = { income: number; expense: number; entries: number };

async function getMonthTotals(start: string, end: string): Promise<MonthTotals> {
  const rows = await db
    .select({
      type: transactions.type,
      total: sql<number>`coalesce(sum(${transactions.amountPaise}), 0)`,
      entries: count(),
    })
    .from(transactions)
    .where(and(gte(transactions.date, start), lte(transactions.date, end)))
    .groupBy(transactions.type);

  let income = 0;
  let expense = 0;
  let entries = 0;
  for (const row of rows) {
    if (row.type === "income") income = Number(row.total ?? 0);
    else expense = Number(row.total ?? 0);
    entries += Number(row.entries ?? 0);
  }
  return { income, expense, entries };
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

export default async function DashboardPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const progress = yearProgress(today);

  const [xpRow] = await db
    .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
    .from(xpEvents);
  const totalXp = Number(xpRow?.total ?? 0);
  const levelInfo = levelFromXp(totalXp);

  const [todayQuest] = await db
    .select()
    .from(quests)
    .where(and(eq(quests.date, today), eq(quests.kind, "daily")))
    .limit(1);

  const month = today.slice(0, 7);
  const monthRange = monthKeyPeriod(month);
  const prevRange = monthKeyPeriod(addMonthsToMonth(month, -1));
  const currentTotals = await getMonthTotals(monthRange.start, monthRange.end);
  const previousTotals = await getMonthTotals(prevRange.start, prevRange.end);

  const incomeDelta = currentTotals.income - previousTotals.income;
  const expenseDelta = currentTotals.expense - previousTotals.expense;

  return (
    <Page>
      <PageHeader
        icon={LayoutDashboard}
        title="Dashboard"
        description={formatDateWithWeekday(today)}
      />

      <div className="mb-8">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[13px] font-medium text-text">{progress.year} in progress</h2>
          <p className="text-[12px] tabular-nums text-text-muted">
            Day {progress.day} of {progress.days} · {progress.percent}% elapsed
          </p>
        </div>
        <ProgressBar
          value={progress.day}
          max={progress.days}
          hideLabel
          label={`${progress.year} year progress`}
        />
      </div>

      <DashboardToday />
      <CalendarSection date={todayISO()} title="Today's calendar" />
      <DashboardGoals />

      <Section
        title="Gym"
        description="Hunter System level from logged workouts and quests."
        action={sectionLink("/gym", "Open Hunter System")}
      >
        <div className="grid gap-6 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:items-start">
          <StatTile
            label="Hunter level"
            value={`Lv ${levelInfo.level} · Rank ${levelInfo.rank}`}
            hint={`${totalXp.toLocaleString("en-IN")} XP total`}
          />
          <div className="space-y-3">
            <ProgressBar
              value={levelInfo.currentLevelXp}
              max={levelInfo.xpForNext}
              label={`Level ${levelInfo.level} progress`}
              valueLabel={`${levelInfo.currentLevelXp} / ${levelInfo.xpForNext} XP`}
            />
            {todayQuest ? (
              <p className="text-[12px] text-text-muted">
                Today&apos;s quest: <span className="text-text">{todayQuest.title}</span> ·{" "}
                {todayQuest.status}
              </p>
            ) : totalXp === 0 ? (
              <EmptyState icon={Swords} title="No workouts logged yet." className="py-0" />
            ) : (
              <p className="text-[12px] text-text-muted">No daily quest for today.</p>
            )}
          </div>
        </div>
      </Section>

      <Section
        title="Finance"
        description={`Income and spending for ${formatMonth(month)}.`}
        action={sectionLink("/finance", "Open finance")}
      >
        {currentTotals.entries === 0 ? (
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
              value={formatINR(currentTotals.income)}
              delta={`${formatINR(incomeDelta, { signed: true })} vs last month`}
              deltaTone={incomeDelta >= 0 ? "positive" : "negative"}
            />
            <StatTile
              label="Spent"
              value={formatINR(currentTotals.expense)}
              delta={`${formatINR(expenseDelta, { signed: true })} vs last month`}
              deltaTone={expenseDelta <= 0 ? "positive" : "negative"}
            />
            <StatTile
              label="Net saved"
              value={formatINR(currentTotals.income - currentTotals.expense)}
              hint={
                currentTotals.income > 0
                  ? `${Math.round(
                      ((currentTotals.income - currentTotals.expense) / currentTotals.income) * 100,
                    )}% of income saved`
                  : "No income logged this month"
              }
            />
          </div>
        )}
      </Section>
    </Page>
  );
}
