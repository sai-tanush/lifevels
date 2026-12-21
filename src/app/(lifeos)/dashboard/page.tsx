import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, gte, lte, ne } from "drizzle-orm";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { GymLevelCard } from "@/components/hunter/gym-level-card";
import { formatLongDayMonth, todayISO, yearPeriod, yearProgress } from "@/lib/dates";
import { formatPercent } from "@/lib/format";
import { getDb } from "@/server/db/context";
import { budgets, goals, trackers } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { getYearVision } from "@/server/services/goals";
import { getSettingValue, HUNTER_NAME_KEY } from "@/server/gamification/hunterSettings";
import { isHunterEnabled } from "@/server/services/onboarding";
import { plannerYear } from "@/components/planning/goal-periods";
import { OnboardingChecklist, type OnboardingItem } from "@/components/planning/onboarding-checklist";
import { DashboardGoals } from "@/components/planning/dashboard-goals";
import { DashboardToday } from "@/components/planning/dashboard-today";
import { DashboardHabits } from "@/components/planning/dashboard-habits";
import { DashboardStats } from "@/components/planning/dashboard-stats";
import { FinanceThisMonthSection } from "@/components/finance/finance-this-month";
import { CalendarSection } from "@/components/platform/calendar-section";
import { SampleDataBanner } from "@/components/onboarding/sample-data-banner";
import { getSetting } from "@/server/settings";
import { ONBOARDING_KEYS } from "@/lib/onboarding";

export const metadata: Metadata = { title: "Dashboard" };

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
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const progress = yearProgress(today);
  const description = `${greetingForNow(timezone)} · ${formatLongDayMonth(today)}`;
  const planYear = plannerYear(today);
  const { start: yearStart, end: yearEnd } = yearPeriod(planYear);
  const hunterEnabled = await isHunterEnabled();
  const [yearVision, goalRows, trackerRows, budgetRows, hunterName, sampleData] = await Promise.all([
    getYearVision(planYear),
    db
      .select({ id: goals.id })
      .from(goals)
      .where(
        and(
          eq(goals.level, "year"),
          ne(goals.status, "archived"),
          gte(goals.periodEnd, yearStart),
          lte(goals.periodStart, yearEnd),
        ),
      ),
    db.select({ id: trackers.id }).from(trackers).where(eq(trackers.active, true)).limit(1),
    db.select({ id: budgets.id }).from(budgets).limit(1),
    getSettingValue(HUNTER_NAME_KEY),
    getSetting(ONBOARDING_KEYS.sampleData),
  ]);
  const onboardingItems: OnboardingItem[] = [
    {
      key: "theme",
      label: `Set your ${planYear} theme`,
      href: "/vision",
      done: yearVision.theme.trim().length > 0,
    },
    { key: "goals", label: "Add 3 yearly goals", href: "/goals", done: goalRows.length >= 3 },
    { key: "trackers", label: "Create your trackers", href: "/hobbies", done: trackerRows.length > 0 },
    { key: "budgets", label: "Set budgets", href: "/finance/budgets", done: budgetRows.length > 0 },
    ...(hunterEnabled
      ? [
          {
            key: "hunter",
            label: "Name your Hunter",
            href: "/gym",
            done: Boolean(hunterName?.trim() && hunterName.trim() !== "Hunter"),
          },
        ]
      : []),
  ];

  return (
    <Page width="dashboard">
      <PageHeader icon={LayoutDashboard} title="Dashboard" description={description} />

      {sampleData === "1" ? <SampleDataBanner /> : null}

      <div className="mb-8 grid grid-cols-1 gap-x-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:mb-12">
        <div className="min-w-0">
          <DashboardToday />
        </div>
        <div className="min-w-0">
          <DashboardHabits />
        </div>
      </div>

      <DashboardStats hunterEnabled={hunterEnabled} />

      <div className="mb-8 md:mb-12">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[13px] font-medium text-text">{progress.year} in progress</h2>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="text-[12px] tabular-nums text-text-muted">
              Day {progress.day} of {progress.days} · {formatPercent(progress.percent)} elapsed
            </p>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
            >
              Open analytics
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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

      <OnboardingChecklist items={onboardingItems} />

      <div className="grid grid-cols-1 gap-x-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <DashboardGoals />
        </div>
        <div className="min-w-0">
          {hunterEnabled ? <GymLevelCard /> : null}
          <FinanceThisMonthSection />
          <CalendarSection date={today} title="Today's calendar" />
        </div>
      </div>
    </Page>
  );
}
