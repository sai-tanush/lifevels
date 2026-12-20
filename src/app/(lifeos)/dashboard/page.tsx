import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { GymLevelCard } from "@/components/hunter/gym-level-card";
import { parseISODate, todayISO, yearProgress } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { DashboardGoals } from "@/components/planning/dashboard-goals";
import { DashboardToday } from "@/components/planning/dashboard-today";
import { DashboardHabits } from "@/components/planning/dashboard-habits";
import { DashboardStats } from "@/components/planning/dashboard-stats";
import { FinanceThisMonthSection } from "@/components/finance/finance-this-month";
import { CalendarSection } from "@/components/platform/calendar-section";

export const metadata: Metadata = { title: "Dashboard" };

function longDateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(parseISODate(date));
}

function greetingForNow(timeZone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(
      new Date(),
    ),
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const progress = yearProgress(today);
  const description = `${greetingForNow(timezone)} · ${longDateLabel(today)}`;

  return (
    <Page width="dashboard">
      <PageHeader icon={LayoutDashboard} title="Dashboard" description={description} />

      <div className="mb-8 md:mb-12">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[13px] font-medium text-text">{progress.year} in progress</h2>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="text-[12px] tabular-nums text-text-muted">
              Day {progress.day} of {progress.days} · {progress.percent}% elapsed
            </p>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
            >
              Open analytics
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <ProgressBar
          value={progress.day}
          max={progress.days}
          hideLabel
          label={`${progress.year} year progress`}
        />
      </div>

      <DashboardStats />

      <div className="grid grid-cols-1 gap-x-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <DashboardToday />
          <DashboardHabits />
        </div>
        <div className="min-w-0">
          <DashboardGoals />
          <GymLevelCard />
          <FinanceThisMonthSection />
          <CalendarSection date={today} title="Today's calendar" />
        </div>
      </div>
    </Page>
  );
}
