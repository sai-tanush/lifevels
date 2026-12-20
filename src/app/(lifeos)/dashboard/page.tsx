import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, count, desc, eq, gte, lte, ne, sql } from "drizzle-orm";
import { ArrowRight, LayoutDashboard, ListChecks, Sun, Swords, Target, Wallet } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { StatTile } from "@/components/lifeos/stat-tile";
import { Button } from "@/components/ui/button";
import { areaColorVar } from "@/lib/area-colors";
import {
  addMonthsToMonth,
  formatDateWithWeekday,
  formatMonth,
  monthKeyPeriod,
  todayISO,
  yearPeriod,
  yearProgress,
} from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { levelFromXp } from "@/lib/xp";
import { db } from "@/server/db/client";
import {
  areas,
  dailyEntries,
  goals,
  quests,
  tasks,
  transactions,
  xpEvents,
} from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";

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
  const year = progress.year;
  const { start: yearStart, end: yearEnd } = yearPeriod(year);

  const [dailyEntry] = await db
    .select()
    .from(dailyEntries)
    .where(eq(dailyEntries.date, today))
    .limit(1);

  const todayTasks = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.dueDate, today), ne(tasks.status, "done"), ne(tasks.status, "cancelled")))
    .orderBy(asc(tasks.sortOrder), asc(tasks.createdAt))
    .limit(3);

  const yearGoals = await db
    .select({
      id: goals.id,
      title: goals.title,
      level: goals.level,
      status: goals.status,
      manualProgress: goals.manualProgress,
      areaName: areas.name,
      areaColor: areas.color,
    })
    .from(goals)
    .leftJoin(areas, eq(goals.areaId, areas.id))
    .where(and(lte(goals.periodStart, yearEnd), gte(goals.periodEnd, yearStart)))
    .orderBy(asc(goals.sortOrder), desc(goals.createdAt));

  const activeGoals = yearGoals.filter((goal) => goal.status === "active");
  const completedGoals = yearGoals.filter((goal) => goal.status === "completed");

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

  const top3 = (dailyEntry?.top3 ?? []).filter((item) => item.trim().length > 0);
  const hasTodayContent = top3.length > 0 || todayTasks.length > 0;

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

      <Section
        title="Today"
        description="Top three priorities and tasks due today."
        action={sectionLink("/today", "Open Today")}
      >
        {!hasTodayContent ? (
          <EmptyState
            icon={Sun}
            title="Nothing planned for today."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/today">Plan today</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            {top3.length > 0 ? (
              <ol className="space-y-1.5">
                {top3.map((item, index) => (
                  <li key={index} className="flex items-start gap-3 text-[14px] text-text">
                    <span className="mt-0.5 shrink-0 font-mono text-[11px] tabular-nums text-text-muted">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            ) : null}
            {todayTasks.length > 0 ? (
              <ul className="divide-y divide-border">
                {todayTasks.map((task) => (
                  <li key={task.id} className="flex items-center gap-2.5 py-2 text-[13.5px]">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-border"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-text">{task.title}</span>
                    {task.priority !== "medium" ? (
                      <span className="shrink-0 text-[11px] text-text-muted">{task.priority}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {todayTasks.length === 0 && dailyEntry ? (
              <EmptyState icon={ListChecks} title="No tasks due today." />
            ) : null}
          </div>
        )}
      </Section>

      <Section
        title="Goals"
        description={`${year} goals by life area.`}
        action={sectionLink("/goals", "Open goals")}
      >
        {yearGoals.length === 0 ? (
          <EmptyState
            icon={Target}
            title={`No goals for ${year} yet.`}
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/goals">Plan goals</Link>
              </Button>
            }
          />
        ) : (
          <div>
            <p className="mb-4 text-[13px] text-text-muted">
              <span className="font-medium tabular-nums text-text">{activeGoals.length}</span>{" "}
              active
              {" · "}
              <span className="font-medium tabular-nums text-text">
                {completedGoals.length}
              </span>{" "}
              completed
            </p>
            {activeGoals.length === 0 ? (
              <EmptyState icon={Target} title="No active goals right now." />
            ) : (
              <ul className="space-y-4">
                {activeGoals.slice(0, 4).map((goal) => (
                  <li key={goal.id} className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: areaColorVar(goal.areaColor ?? undefined),
                          }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-[13.5px] text-text">{goal.title}</span>
                      </div>
                      <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                        {goal.manualProgress}%{goal.areaName ? ` · ${goal.areaName}` : ""}
                      </span>
                    </div>
                    <ProgressBar
                      value={goal.manualProgress}
                      max={100}
                      hideLabel
                      label={goal.title}
                      color={goal.areaColor ? areaColorVar(goal.areaColor) : "var(--accent)"}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Section>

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
