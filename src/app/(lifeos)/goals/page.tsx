import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { Target } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Button } from "@/components/ui/button";
import { areaColorVar } from "@/lib/area-colors";
import { todayISO, yearPeriod } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { db } from "@/server/db/client";
import { trackers, type Goal, type GoalLevel } from "@/server/db/schema";
import {
  STATIC_METRIC_SOURCES,
  getPlanningSnapshot,
  trackerMetricSources,
} from "@/server/services/goals";
import { GoalFormCollapsible } from "@/components/planning/goal-form";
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
  const params = await searchParams;
  const activeLevel = parseLevel(params.level);
  const today = todayISO();
  const year = plannerYear(today);
  const { start: yearStart, end: yearEnd } = yearPeriod(year);

  const [snapshot, trackerRows] = await Promise.all([
    getPlanningSnapshot(),
    db
      .select({ id: trackers.id, name: trackers.name })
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
  const metricSources = [
    ...STATIC_METRIC_SOURCES.map((option) => ({ value: option.value, label: option.label })),
    ...trackerMetricSources(trackerRows),
  ];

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

  const addGoalControl = (
    <GoalFormCollapsible
      triggerLabel="New goal"
      areas={areaOptions}
      parents={parentOptions}
      metricSources={metricSources}
      defaultLevel={activeLevel}
      defaultPeriod={defaultPeriodForLevel(activeLevel, `${year}-01-01`)}
      submitLabel="Add goal"
    />
  );

  return (
    <Page>
      <PageHeader
        icon={Target}
        title="Goals"
        description={`Year, quarter, month and week goals by life area. Progress rolls up from child goals, linked tasks and live metrics.`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/goals/week">Weekly planning</Link>
          </Button>
        }
      />

      <nav aria-label="Goal levels" className="mb-5 flex flex-wrap items-center gap-1">
        {GOAL_LEVEL_ORDER.map((level) => {
          const active = level === activeLevel;
          return (
            <Link
              key={level}
              href={level === "year" ? "/goals" : `/goals?level=${level}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150 ease-out md:h-8",
                active
                  ? "bg-bg-muted text-text"
                  : "text-text-muted hover:bg-bg-subtle hover:text-text",
              )}
            >
              {GOAL_LEVEL_LABELS[level]} goals
              <span className="text-[11px] tabular-nums text-text-muted">{counts[level]}</span>
            </Link>
          );
        })}
        <span className="ml-auto text-[12px] tabular-nums text-text-muted">{year}</span>
      </nav>

      {snapshot.goals.length === 0 ? (
        <>
          <EmptyState
            icon={Target}
            title={`No goals for ${year} yet.`}
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/goals/week">Plan this week</Link>
              </Button>
            }
          />
          <div className="mt-5">{addGoalControl}</div>
        </>
      ) : (
        <>
          <div className="mb-6">{addGoalControl}</div>

          {groups.length === 0 ? (
            <EmptyState
              icon={Target}
              title={`No ${GOAL_LEVEL_LABELS[activeLevel].toLowerCase()} goals for ${year} yet.`}
              action={
                activeLevel !== "year" ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/goals">View year goals</Link>
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/goals/week">Plan this week</Link>
                  </Button>
                )
              }
            />
          ) : (
            <div className="space-y-8">
              {groups.map((group) => {
                const area = group.areaId ? areaById.get(group.areaId) : undefined;
                const nodes = buildGoalTree(
                  snapshot.goals,
                  group.roots,
                  snapshot.progress,
                  areaById,
                );
                return (
                  <section key={group.key}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-3">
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
                      <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                        {group.roots.length} {group.roots.length === 1 ? "goal" : "goals"}
                      </span>
                    </div>
                    <GoalTree nodes={nodes} defaultOpenDepth={1} />
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </Page>
  );
}
