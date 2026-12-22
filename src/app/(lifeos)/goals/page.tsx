import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { Target } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { ScrollTabs } from "@/components/lifeos/scroll-tabs";
import { Button } from "@/components/ui/button";
import { areaColorVar } from "@/lib/area-colors";
import { todayISO, yearPeriod } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import { trackers, type Goal, type GoalLevel } from "@/server/db/schema";
import {
  STATIC_METRIC_SOURCES,
  getPlanningSnapshot,
  trackerMetricSources,
} from "@/server/services/goals";
import { GoalFormCollapsible } from "@/components/planning/goal-form";
import { PageTour } from "@/components/onboarding/tours/page-tour";
import { GoalTree } from "@/components/planning/goal-tree";
import { buildGoalTree } from "@/components/planning/goal-tree-data";
import {
  GOAL_LEVEL_LABELS,
  GOAL_LEVEL_ORDER,
  defaultPeriodForLevel,
  plannerYear,
} from "@/components/planning/goal-periods";

export const metadata: Metadata = { title: "Goals" };

type GoalsSearchParams = { level?: string };

function parseLevel(value: string | undefined): GoalLevel {
  return GOAL_LEVEL_ORDER.includes(value as GoalLevel) ? (value as GoalLevel) : "year";
}

export default async function GoalsPage({
  searchParams,
}: {
  searchParams: Promise<GoalsSearchParams>;
}) {
  const db = await getDb();
  const params = await searchParams;
  const activeLevel = parseLevel(params.level);
  const today = todayISO();
  const year = plannerYear(today);
  const { start: yearStart, end: yearEnd } = yearPeriod(year);

  const [snapshot, trackerRows] = await Promise.all([
    getPlanningSnapshot(),
    db
      .select({ id: trackers.id, name: trackers.name, unit: trackers.unit })
      .from(trackers)
      .orderBy(asc(trackers.sortOrder), asc(trackers.name)),
  ]);

  const areaById = new Map(snapshot.areas.map((area) => [area.id, area]));
  const areaOptions = snapshot.areas.map((area) => ({ id: area.id, name: area.name }));
  const parentOptions = snapshot.goals.map((goal) => ({
    id: goal.id,
    title: goal.title,
    level: goal.level,
    periodStart: goal.periodStart,
    periodEnd: goal.periodEnd,
  }));
  const metricSources = [...STATIC_METRIC_SOURCES, ...trackerMetricSources(trackerRows)];

  const yearGoals = snapshot.goals.filter(
    (goal) => goal.periodStart <= yearEnd && goal.periodEnd >= yearStart,
  );
  const counts: Record<GoalLevel, number> = { year: 0, quarter: 0, month: 0, week: 0 };
  for (const goal of yearGoals) counts[goal.level] += 1;

  const roots = yearGoals.filter((goal) => goal.level === activeLevel);

  const groups: Array<{ key: string; areaId: string | null; roots: Goal[] }> = [];
  for (const area of snapshot.areas) {
    const areaRoots = roots.filter((goal) => goal.areaId === area.id);
    if (areaRoots.length > 0) groups.push({ key: area.id, areaId: area.id, roots: areaRoots });
  }
  const unassigned = roots.filter((goal) => !goal.areaId || !areaById.has(goal.areaId));
  if (unassigned.length > 0) groups.push({ key: "unassigned", areaId: null, roots: unassigned });

  return (
    <Page>
      <PageTour tourId="goals" />
      <div data-tour="goals-header">
        <PageHeader
          icon={Target}
          title="Goals"
          description={`What ${year} is for.`}
          actions={
            <div className="flex flex-wrap items-center gap-2" data-tour="goals-add">
              <Button asChild variant="outline" size="sm">
                <Link href="/goals/week">Weekly planning</Link>
              </Button>
              <GoalFormCollapsible
                triggerLabel="New goal"
                triggerVariant="default"
                areas={areaOptions}
                parents={parentOptions}
                metricSources={metricSources}
                defaultLevel={activeLevel}
                defaultPeriod={defaultPeriodForLevel(activeLevel, `${year}-01-01`)}
                submitLabel="Add goal"
                sheetDescription="Name the goal, pick its period and choose how progress is tracked."
              />
            </div>
          }
        />
      </div>

      <div data-tour="goals-levels">
        <ScrollTabs
          ariaLabel="Goal levels"
          activeKey={activeLevel}
          className="mb-6"
          items={GOAL_LEVEL_ORDER.map((level) => ({
            key: level,
            label: `${GOAL_LEVEL_LABELS[level]} goals`,
            href: level === "year" ? "/goals" : `/goals?level=${level}`,
            meta: counts[level] > 0 ? counts[level] : undefined,
          }))}
        />
      </div>

      <div data-tour="goals-list">
      {snapshot.goals.length === 0 ? (
        <EmptyState
          icon={Target}
          title={`No goals for ${year} yet.`}
          action={
            <GoalFormCollapsible
              triggerLabel="Add your first goal"
              triggerVariant="default"
              areas={areaOptions}
              parents={parentOptions}
              metricSources={metricSources}
              defaultLevel="year"
              defaultPeriod={defaultPeriodForLevel("year", `${year}-01-01`)}
              submitLabel="Add goal"
              sheetDescription="Name the goal, pick its period and choose how progress is tracked."
            />
          }
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Target}
          title={`No ${GOAL_LEVEL_LABELS[activeLevel].toLowerCase()} goals yet.`}
          action={
            activeLevel !== "year" ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/goals">View year goals</Link>
              </Button>
            ) : (
              <GoalFormCollapsible
                triggerLabel="Add a year goal"
                triggerVariant="outline"
                areas={areaOptions}
                parents={parentOptions}
                metricSources={metricSources}
                defaultLevel="year"
                defaultPeriod={defaultPeriodForLevel("year", `${year}-01-01`)}
                submitLabel="Add goal"
                sheetDescription="Name the goal, pick its period and choose how progress is tracked."
              />
            )
          }
        />
      ) : (
        <div className="space-y-8 md:space-y-12">
          {groups.map((group) => {
            const area = group.areaId ? areaById.get(group.areaId) : undefined;
            const nodes = buildGoalTree(snapshot.goals, group.roots, snapshot.progress, areaById);
            return (
              <section key={group.key}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <h2 className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-text">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor: areaColorVar(area?.color ?? "gray"),
                      }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{area?.name ?? "Unassigned"}</span>
                  </h2>
                  <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-bg-muted px-1.5 text-[11px] font-medium tabular-nums text-text-muted">
                    {group.roots.length}
                  </span>
                </div>
                <GoalTree
                  nodes={nodes}
                  defaultOpenDepth={1}
                  formContext={{ areas: areaOptions, parents: parentOptions, metricSources }}
                />
              </section>
            );
          })}
        </div>
      )}
      </div>
    </Page>
  );
}
