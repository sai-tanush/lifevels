import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc } from "drizzle-orm";
import {
  ArrowLeft,
  CalendarDays,
  Circle,
  ListChecks,
  Repeat,
  Target,
  TrendingUp,
} from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader, PropertyRow } from "@/components/lifeos/page-header";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { areaColorVar } from "@/lib/area-colors";
import { formatDate } from "@/lib/dates";
import { db } from "@/server/db/client";
import { trackers } from "@/server/db/schema";
import {
  STATIC_METRIC_SOURCES,
  getGoalProgressHistory,
  getPlanningSnapshot,
  goalAncestors,
  metricSourceLabel,
  trackerMetricSources,
} from "@/server/services/goals";
import { sortTasks } from "@/server/services/tasks";
import { GoalFormCollapsible } from "@/components/planning/goal-form";
import { GoalTree } from "@/components/planning/goal-tree";
import { buildGoalTree } from "@/components/planning/goal-tree-data";
import {
  GoalStatusControl,
  ManualProgressControl,
  DeleteGoalButton,
} from "@/components/planning/goal-actions";
import {
  GOAL_LEVEL_LABELS,
  defaultPeriodForLevel,
  goalPeriodLabel,
  goalPeriodRange,
  nextChildLevel,
} from "@/components/planning/goal-periods";
import {
  Sparkline,
  formatMetricNumber,
  progressSourceLabel,
  progressValueLabel,
} from "@/components/planning/goal-progress";
import { QuickAddTask, TaskRow } from "@/components/planning/task-controls";

type GoalDetailParams = { id: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<GoalDetailParams>;
}): Promise<Metadata> {
  const { id } = await params;
  const snapshot = await getPlanningSnapshot();
  const goal = snapshot.goals.find((row) => row.id === id);
  return { title: goal?.title ?? "Goal" };
}

export default async function GoalDetailPage({ params }: { params: Promise<GoalDetailParams> }) {
  const { id } = await params;
  const [snapshot, trackerRows] = await Promise.all([
    getPlanningSnapshot(),
    db
      .select({ id: trackers.id, name: trackers.name })
      .from(trackers)
      .orderBy(asc(trackers.sortOrder), asc(trackers.name)),
  ]);

  const goal = snapshot.goals.find((row) => row.id === id);
  if (!goal) notFound();

  const areaById = new Map(snapshot.areas.map((area) => [area.id, area]));
  const area = goal.areaId ? areaById.get(goal.areaId) : undefined;
  const progress = snapshot.progress.get(goal.id) ?? {
    pct: Math.max(0, Math.min(100, goal.manualProgress)),
    value: null,
    target: goal.targetValue ?? null,
    source: "manual" as const,
    childCount: 0,
    taskCount: 0,
    doneTaskCount: 0,
  };
  const color = areaColorVar(area?.color ?? "gray");
  const progressColor = area ? color : "var(--accent)";

  const children = snapshot.goals
    .filter((row) => row.parentId === goal.id)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.periodStart.localeCompare(b.periodStart));
  const linkedTasks = sortTasks(snapshot.tasks.filter((task) => task.goalId === goal.id));
  const ancestors = goalAncestors(goal, snapshot.goals);
  const history = await getGoalProgressHistory(goal, snapshot);

  const goalOptions = snapshot.goals.map((row) => ({ id: row.id, title: row.title }));
  const areaOptions = snapshot.areas.map((row) => ({
    id: row.id,
    name: row.name,
    color: row.color,
  }));
  const formAreas = snapshot.areas.map((row) => ({ id: row.id, name: row.name }));
  const formParents = snapshot.goals.map((row) => ({
    id: row.id,
    title: row.title,
    level: row.level,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
  }));
  const metricSources = [
    ...STATIC_METRIC_SOURCES.map((option) => ({ value: option.value, label: option.label })),
    ...trackerMetricSources(trackerRows),
  ];

  const childLevel = nextChildLevel(goal.level);
  const metricLabel = metricSourceLabel(goal.metricSource);

  return (
    <Page>
      <div className="mb-4">
        <Link
          href="/goals"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          All goals
        </Link>
      </div>

      <PageHeader
        icon={Target}
        title={goal.title}
        description={goal.description ?? undefined}
        actions={
          <GoalStatusControl goalId={goal.id} status={goal.status} />
        }
        meta={
          <>
            <PropertyRow icon={Circle} label="Area">
              {area ? (
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  {area.name}
                </span>
              ) : (
                <span className="text-text-muted">No area</span>
              )}
            </PropertyRow>
            <PropertyRow icon={Target} label="Level">
              <span>
                {GOAL_LEVEL_LABELS[goal.level]} ·{" "}
                <span className="tabular-nums">{goalPeriodLabel(goal.level, goal.periodStart)}</span>
              </span>
            </PropertyRow>
            <PropertyRow icon={CalendarDays} label="Period">
              <span className="tabular-nums">{goalPeriodRange(goal.periodStart, goal.periodEnd)}</span>
            </PropertyRow>
            <PropertyRow icon={Repeat} label="Parent">
              {ancestors.length > 0 ? (
                <span className="flex flex-wrap items-center gap-1">
                  {ancestors.map((ancestor, index) => (
                    <span key={ancestor.id} className="inline-flex items-center gap-1">
                      {index > 0 ? (
                        <span className="text-text-muted" aria-hidden="true">
                          /
                        </span>
                      ) : null}
                      <Link
                        href={`/goals/${ancestor.id}`}
                        className="text-text underline-offset-2 transition-colors duration-150 ease-out hover:text-accent hover:underline"
                      >
                        {ancestor.title}
                      </Link>
                    </span>
                  ))}
                </span>
              ) : (
                <span className="text-text-muted">No parent goal</span>
              )}
            </PropertyRow>
            <PropertyRow icon={TrendingUp} label="Target">
              {goal.targetValue !== null ? (
                <span className="tabular-nums">{formatMetricNumber(goal, goal.targetValue)}</span>
              ) : (
                <span className="text-text-muted">Open-ended</span>
              )}
            </PropertyRow>
            <PropertyRow icon={Repeat} label="Track automatically">
              {metricLabel ? (
                <span>{metricLabel}</span>
              ) : (
                <span className="text-text-muted">No — manual or roll-up</span>
              )}
            </PropertyRow>
            <PropertyRow icon={Target} label="Progress">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <div className="w-full max-w-[300px]">
                    <ProgressBar
                      value={progress.pct}
                      max={100}
                      hideLabel
                      label={`${goal.title} progress`}
                      color={progressColor}
                    />
                  </div>
                  <span className="text-[12px] tabular-nums text-text-muted">
                    {progressValueLabel(goal, progress)}
                  </span>
                  <span className="text-[12px] text-text-muted">
                    · {progressSourceLabel(progress.source)}
                  </span>
                </div>
                {progress.source === "manual" ? (
                  <ManualProgressControl goalId={goal.id} value={goal.manualProgress} />
                ) : (
                  <p className="text-[12px] text-text-muted">
                    {progress.source === "metric"
                      ? `Live from ${metricLabel ?? "the bound metric"} for this period.`
                      : `Averaged from ${progress.childCount} sub-goal${
                          progress.childCount === 1 ? "" : "s"
                        } and ${progress.taskCount} linked task${
                          progress.taskCount === 1 ? "" : "s"
                        }.`}
                  </p>
                )}
              </div>
            </PropertyRow>
          </>
        }
      />

      <div className="mb-8">
        <GoalFormCollapsible
          key={goal.id}
          triggerLabel="Edit goal"
          areas={formAreas}
          parents={formParents}
          metricSources={metricSources}
          goal={{
            id: goal.id,
            title: goal.title,
            description: goal.description,
            areaId: goal.areaId,
            level: goal.level,
            parentId: goal.parentId,
            periodStart: goal.periodStart,
            periodEnd: goal.periodEnd,
            status: goal.status,
            targetValue: goal.targetValue,
            unit: goal.unit,
            metricSource: goal.metricSource,
            manualProgress: goal.manualProgress,
          }}
          submitLabel="Save goal"
        />
      </div>

      <Section
        title="Sub-goals"
        description="Child goals roll up into this goal's progress unless it is metric-bound."
      >
        {children.length === 0 ? (
          <div className="space-y-4">
            <EmptyState
              icon={Target}
              title="No sub-goals yet."
              action={
                childLevel ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/goals?level=${childLevel}`}>
                      Browse {GOAL_LEVEL_LABELS[childLevel].toLowerCase()} goals
                    </Link>
                  </Button>
                ) : undefined
              }
            />
            {childLevel ? (
              <GoalFormCollapsible
                triggerLabel={`Add ${GOAL_LEVEL_LABELS[childLevel].toLowerCase()} goal`}
                areas={formAreas}
                parents={formParents}
                metricSources={metricSources}
                defaultLevel={childLevel}
                defaultPeriod={defaultPeriodForLevel(childLevel, goal.periodStart)}
                defaultParentId={goal.id}
                submitLabel="Add sub-goal"
              />
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <GoalTree
              nodes={buildGoalTree(snapshot.goals, children, snapshot.progress, areaById)}
              defaultOpenDepth={2}
            />
            {childLevel ? (
              <GoalFormCollapsible
                triggerLabel={`Add ${GOAL_LEVEL_LABELS[childLevel].toLowerCase()} goal`}
                areas={formAreas}
                parents={formParents}
                metricSources={metricSources}
                defaultLevel={childLevel}
                defaultPeriod={defaultPeriodForLevel(childLevel, goal.periodStart)}
                defaultParentId={goal.id}
                submitLabel="Add sub-goal"
              />
            ) : null}
          </div>
        )}
      </Section>

      <Section
        title="Linked tasks"
        description={`${linkedTasks.length} task${linkedTasks.length === 1 ? "" : "s"} linked${
          progress.source === "rollup" ? ` · ${progress.doneTaskCount} done` : ""
        }. Completed tasks count toward roll-up progress.`}
      >
        <div className="space-y-4">
          <QuickAddTask
            defaultGoalId={goal.id}
            defaultAreaId={goal.areaId}
            placeholder="Add a task for this goal, then press Enter"
            showDueHint={false}
          />
          {linkedTasks.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="No tasks linked yet."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href="/tasks">Open tasks</Link>
                </Button>
              }
            />
          ) : (
            <ul>
              {linkedTasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  goals={goalOptions}
                  areas={areaOptions}
                  showGoal={false}
                />
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section
        title="Progress history"
        description={
          progress.source === "metric"
            ? `Computed for each date in the period from ${metricLabel ?? "the metric source"}.`
            : "Reconstructed from goal statuses, child goals and linked tasks over the period."
        }
      >
        <div>
          <Sparkline points={history} color={progressColor} />
          {history.length >= 2 ? (
            <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-text-muted">
              <span>{formatDate(history[0].date)}</span>
              <span>{formatDate(history[history.length - 1].date)}</span>
            </div>
          ) : null}
        </div>
      </Section>

      <div className="mt-8 border-t border-border pt-6">
        <DeleteGoalButton goalId={goal.id} />
      </div>
    </Page>
  );
}
