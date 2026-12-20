import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { GymLevelCard } from "@/components/hunter/gym-level-card";
import {
  todayISO,
  yearProgress,
} from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { DashboardGoals } from "@/components/planning/dashboard-goals";
import { DashboardToday } from "@/components/planning/dashboard-today";
import { FinanceThisMonthSection } from "@/components/finance/finance-this-month";
import { CalendarSection } from "@/components/platform/calendar-section";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const progress = yearProgress(today);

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

      <DashboardToday />
      <CalendarSection date={todayISO()} title="Today's calendar" />
      <DashboardGoals />

      <GymLevelCard />

      <FinanceThisMonthSection />
    </Page>
  );
}
