import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { ArrowRight, LayoutDashboard, Swords } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { StatTile } from "@/components/lifeos/stat-tile";
import { todayISO, yearProgress } from "@/lib/dates";
import { levelFromXp } from "@/lib/xp";
import { db } from "@/server/db/client";
import { quests, xpEvents } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { DashboardGoals } from "@/components/planning/dashboard-goals";
import { DashboardToday } from "@/components/planning/dashboard-today";
import { FinanceThisMonthSection } from "@/components/finance/finance-this-month";
import { CalendarSection } from "@/components/platform/calendar-section";

export const metadata: Metadata = { title: "Dashboard" };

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


  return (
    <Page>
      <PageHeader
        icon={LayoutDashboard}
        title="Dashboard"
        description="Your day, goals, money and training at a glance."
      />

      <div className="mb-8">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[13px] font-medium text-text">{progress.year} in progress</h2>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="text-[12px] tabular-nums text-text-muted">
              Day {progress.day} of {progress.days} · {progress.percent}% elapsed
            </p>
            {sectionLink("/analytics", "Open analytics")}
          </div>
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

      <FinanceThisMonthSection />
    </Page>
  );
}
