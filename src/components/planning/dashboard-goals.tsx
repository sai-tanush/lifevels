import Link from "next/link";
import { ArrowRight, Target } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { areaColorVar } from "@/lib/area-colors";
import { todayISO, yearPeriod } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { getPlanningSnapshot, getYearVision } from "@/server/services/goals";
import { plannerYear } from "@/components/planning/goal-periods";
import { progressValueLabel } from "@/components/planning/goal-progress";

export async function DashboardGoals() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const year = plannerYear(today);
  const { start: yearStart, end: yearEnd } = yearPeriod(year);
  const [snapshot, yearlyVision] = await Promise.all([
    getPlanningSnapshot(),
    getYearVision(year),
  ]);

  const areaById = new Map(snapshot.areas.map((area) => [area.id, area]));
  const yearGoals = snapshot.goals.filter(
    (goal) =>
      goal.level === "year" && goal.periodStart <= yearEnd && goal.periodEnd >= yearStart,
  );
  const activeGoals = yearGoals.filter((goal) => goal.status === "active");
  const completedGoals = yearGoals.filter((goal) => goal.status === "completed");
  const topGoals = activeGoals.slice(0, 4);
  const theme = yearlyVision.theme.trim();

  return (
    <Section
      title={`${year} Goals`}
      description="The year, by area."
      action={
        <Link
          href="/goals"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
        >
          Open goals
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      }
    >
      {theme ? (
        <div className="mb-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="text-[12px] font-medium text-text-muted">{year} theme</span>
            <Link
              href="/vision"
              className="text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
            >
              Edit vision
            </Link>
          </div>
          <p className="mt-1 max-w-[720px] text-[16px] leading-snug text-text">{theme}</p>
        </div>
      ) : (
        <p className="mb-6 text-[12px] text-text-muted">
          No {year} theme set yet.{" "}
          <Link href="/vision" className="text-accent-text underline underline-offset-2 hover:text-accent-hover">
            Set a theme
          </Link>
        </p>
      )}

      {yearGoals.length === 0 ? (
        <EmptyState
          icon={Target}
          title={`No yearly goals for ${year} yet.`}
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/goals">Plan goals</Link>
            </Button>
          }
        />
      ) : (
        <div>
          <p className="mb-4 text-[13px] text-text-muted">
            <span className="font-medium tabular-nums text-text">{activeGoals.length}</span> active
            {completedGoals.length > 0 ? (
              <>
                {" · "}
                <span className="font-medium tabular-nums text-text">{completedGoals.length}</span>{" "}
                completed
              </>
            ) : null}
          </p>
          {topGoals.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No active yearly goals right now."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href="/goals">Open goals</Link>
                </Button>
              }
            />
          ) : (
            <ul className="space-y-4">
              {topGoals.map((goal) => {
                const area = goal.areaId ? areaById.get(goal.areaId) : undefined;
                const progress = snapshot.progress.get(goal.id) ?? {
                  pct: Math.max(0, Math.min(100, goal.manualProgress)),
                  value: null,
                  target: goal.targetValue ?? null,
                  source: "manual" as const,
                  childCount: 0,
                  taskCount: 0,
                  doneTaskCount: 0,
                  sourceMissing: false,
                };
                const color = area ? areaColorVar(area.color) : "var(--accent)";
                return (
                  <li key={goal.id}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/goals/${goal.id}`}
                          className="flex min-w-0 items-center gap-2 text-[14px] text-text transition-colors duration-150 ease-out hover:text-accent-text"
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: areaColorVar(area?.color ?? "gray") }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{goal.title}</span>
                        </Link>
                        {area ? (
                          <p className="mt-0.5 pl-4 text-[12px] text-text-muted">{area.name}</p>
                        ) : null}
                      </div>
                      <span className="shrink-0 whitespace-nowrap pt-0.5 text-right text-[12px] tabular-nums text-text-muted">
                        {progressValueLabel(goal, progress)}
                      </span>
                    </div>
                    <ProgressBar
                      value={progress.pct}
                      max={100}
                      hideLabel
                      label={goal.title}
                      color={color}
                      className="mt-2 w-full"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Section>
  );
}
