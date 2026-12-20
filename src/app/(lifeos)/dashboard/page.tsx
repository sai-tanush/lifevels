import type { Metadata } from "next";
import { LayoutDashboard } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { GymLevelCard } from "@/components/hunter/gym-level-card";
import {
  formatDateWithWeekday,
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

      <GymLevelCard />

      <FinanceThisMonthSection />
    </Page>
  );
}
