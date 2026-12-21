import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Target,
} from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { Button } from "@/components/ui/button";
import {
  addDays,
  formatDate,
  formatInTimeZone,
  isValidISODate,
  isoWeekNumber,
  parseISODate,
  todayISO,
  weekPeriod,
} from "@/lib/dates";
import { formatPercent } from "@/lib/format";
import { db } from "@/server/db/client";
import { trackers } from "@/server/db/schema";
import {
  STATIC_METRIC_SOURCES,
  computeProgressMap,
  getPlanningSnapshot,
  trackerMetricSources,
} from "@/server/services/goals";
import { sortTasks } from "@/server/services/tasks";
import { GoalFormCollapsible } from "@/components/planning/goal-form";
import { GoalTree } from "@/components/planning/goal-tree";
import { buildGoalTree } from "@/components/planning/goal-tree-data";
import { TaskCollection } from "@/components/planning/task-controls";
import { TASK_PRIORITY_LABELS } from "@/components/planning/task-utils";
import { ScheduleTaskButton } from "@/components/planning/weekly-planner";

export const metadata: Metadata = { title: "Weekly planning" };

type WeekSearchParams = { date?: string };

function shortDayMonth(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(parseISODate(date));
}

export default async function WeeklyPlanningPage({
  searchParams,
}: {
  searchParams: Promise<WeekSearchParams>;
}) {
  const params = await searchParams;
  const today = todayISO();
  const anchor = params.date && isValidISODate(params.date) ? params.date : today;
  const week = weekPeriod(anchor);
  const lastWeek = { start: addDays(week.start, -7), end: addDays(week.start, -1) };
  const prevAnchor = addDays(week.start, -7);
  const nextAnchor = addDays(week.start, 7);
  const isCurrentWeek = today >= week.start && today <= week.end;
  const targetDate = isCurrentWeek ? today : week.start;

  const [snapshot, trackerRows] = await Promise.all([
    getPlanningSnapshot(),
    db
      .select({ id: trackers.id, name: trackers.name, unit: trackers.unit })
      .from(trackers)
      .orderBy(asc(trackers.sortOrder), asc(trackers.name)),
  ]);

  const areaById = new Map(snapshot.areas.map((area) => [area.id, area]));
  const goalOptions = snapshot.goals.map((goal) => ({ id: goal.id, title: goal.title }));
  const areaOptions = snapshot.areas.map((area) => ({
    id: area.id,
    name: area.name,
    color: area.color,
  }));
  const formAreas = snapshot.areas.map((area) => ({ id: area.id, name: area.name }));
  const formParents = snapshot.goals.map((goal) => ({
    id: goal.id,
    title: goal.title,
    level: goal.level,
    periodStart: goal.periodStart,
    periodEnd: goal.periodEnd,
  }));
  const metricSources = [...STATIC_METRIC_SOURCES, ...trackerMetricSources(trackerRows)];

  const weekGoals = snapshot.goals.filter(
    (goal) => goal.periodStart <= week.end && goal.periodEnd >= week.start,
  );
  const weekGoalIds = new Set(weekGoals.map((goal) => goal.id));
  const weekGoalRoots = weekGoals.filter(
    (goal) => !goal.parentId || !weekGoalIds.has(goal.parentId),
  );

  const weekTasks = sortTasks(
    snapshot.tasks.filter(
      (task) =>
        task.dueDate !== null &&
        task.dueDate >= week.start &&
        task.dueDate <= week.end &&
        task.status !== "cancelled",
    ),
  );
  const weekDone = weekTasks.filter((task) => task.status === "done").length;

  const backlogTasks = sortTasks(
    snapshot.tasks.filter(
      (task) => !task.dueDate && task.status !== "done" && task.status !== "cancelled",
    ),
  );

  const lastWeekDue = snapshot.tasks.filter(
    (task) =>
      task.dueDate !== null &&
      task.dueDate >= lastWeek.start &&
      task.dueDate <= lastWeek.end &&
      task.status !== "cancelled",
  );
  const lastWeekDueDone = lastWeekDue.filter((task) => task.status === "done").length;
  const lastWeekCompletedAny = snapshot.tasks.filter((task) => {
    if (!task.doneAt) return false;
    const date = formatInTimeZone(new Date(task.doneAt));
    return date >= lastWeek.start && date <= lastWeek.end;
  }).length;
  const lastWeekGoals = snapshot.goals.filter(
    (goal) => goal.periodStart <= lastWeek.end && goal.periodEnd >= lastWeek.start,
  );
  const lastWeekProgress = await computeProgressMap(snapshot.goals, snapshot.tasks, {
    asOf: lastWeek.end,
  });
  const lastWeekAvg =
    lastWeekGoals.length === 0
      ? 0
      : Math.round(
          lastWeekGoals.reduce(
            (total, goal) => total + (lastWeekProgress.get(goal.id)?.pct ?? 0),
            0,
          ) / lastWeekGoals.length,
        );
  const lastWeekGoalsCompleted = snapshot.goals.filter((goal) => {
    if (goal.status !== "completed") return false;
    const date = formatInTimeZone(goal.updatedAt);
    return date >= lastWeek.start && date <= lastWeek.end;
  }).length;
  const hasLastWeekData =
    lastWeekDue.length > 0 ||
    lastWeekGoals.length > 0 ||
    lastWeekCompletedAny > 0 ||
    lastWeekGoalsCompleted > 0;

  return (
    <Page>
      <div className="mb-4">
        <Link
          href="/goals"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          All goals
        </Link>
      </div>

      <PageHeader
        icon={CalendarDays}
        title="Weekly planning"
        description="Shape the week ahead."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isCurrentWeek ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/goals/week">This week</Link>
              </Button>
            ) : null}
            <div className="inline-flex items-center rounded-md border border-border bg-bg">
              <Link
                href={`/goals/week?date=${prevAnchor}`}
                aria-label="Previous week"
                className="inline-flex h-11 w-11 items-center justify-center rounded-l-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-8 md:w-8"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <span className="inline-flex h-11 items-center border-x border-border px-2.5 text-[12px] font-medium tabular-nums text-text md:h-8 md:px-3">
                Week {isoWeekNumber(week.start)}
                <span className="ml-1.5 text-text-muted">
                  {shortDayMonth(week.start)} – {shortDayMonth(week.end)}
                </span>
              </span>
              <Link
                href={`/goals/week?date=${nextAnchor}`}
                aria-label="Next week"
                className="inline-flex h-11 w-11 items-center justify-center rounded-r-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-8 md:w-8"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </div>
        }
      />

      <Section
        title="Last week"
        description={`${formatDate(lastWeek.start)} – ${formatDate(lastWeek.end)}`}
      >
        {hasLastWeekData ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <StatTile
              compact
              className="rounded-md bg-bg-subtle px-3 py-2.5"
              label="Tasks done"
              value={lastWeekCompletedAny}
              hint={`${lastWeekDueDone} of ${lastWeekDue.length} due that week`}
            />
            <StatTile
              compact
              className="rounded-md bg-bg-subtle px-3 py-2.5"
              label="Goal progress"
              value={formatPercent(lastWeekAvg)}
              hint={
                lastWeekGoals.length === 0
                  ? "No goals last week"
                  : `Average across ${lastWeekGoals.length} goal${
                      lastWeekGoals.length === 1 ? "" : "s"
                    }`
              }
            />
            <StatTile
              compact
              className="col-span-2 rounded-md bg-bg-subtle px-3 py-2.5 sm:col-span-1"
              label="Goals completed"
              value={lastWeekGoalsCompleted}
              hint="During the week"
            />
          </div>
        ) : (
          <p className="text-[13px] leading-relaxed text-text-muted">
            Nothing logged last week yet. Your first recap will appear here once tasks, goals and
            check-ins start rolling in.
          </p>
        )}
      </Section>

      <Section
        title="This week's goals"
        description="Pick what matters this week."
        action={
          <GoalFormCollapsible
            triggerLabel="Add weekly goal"
            areas={formAreas}
            parents={formParents}
            metricSources={metricSources}
            defaultLevel="week"
            defaultPeriod={week}
            submitLabel="Add week goal"
            sheetDescription="Pick a goal, parent and metric for this week."
          />
        }
      >
        <div className="space-y-5">
          {weekGoals.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No goals this week yet."
              action={
                snapshot.goals.length === 0 ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/goals">Set a yearly goal</Link>
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/goals?level=quarter">Browse quarter goals</Link>
                  </Button>
                )
              }
            />
          ) : (
            <GoalTree
              nodes={buildGoalTree(weekGoals, weekGoalRoots, snapshot.progress, areaById)}
              defaultOpenDepth={1}
            />
          )}
        </div>
      </Section>

      <Section
        title="This week's tasks"
        description={`${weekTasks.length} planned${weekDone > 0 ? ` · ${weekDone} done` : ""}`}
      >
        <div className="space-y-5">
          <TaskCollection
            tasks={weekTasks}
            goals={goalOptions}
            areas={areaOptions}
            quickAdd={{ today, defaultDueDate: targetDate, placeholder: "Add a task…" }}
            emptyState={
              <EmptyState
                icon={ListChecks}
                title="No tasks this week yet."
                action={
                  backlogTasks.length > 0 ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href="/tasks?view=backlog">Open backlog</Link>
                    </Button>
                  ) : undefined
                }
              />
            }
          />

          {backlogTasks.length > 0 ? (
            <div className="pt-2">
              <h3 className="mb-1 text-[12px] font-medium text-text-muted">
                Move a task into this week
              </h3>
              <ul>
                {backlogTasks.slice(0, 20).map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="line-clamp-2 break-words text-[14px] text-text">{task.title}</p>
                      <p className="mt-0.5 text-[12px] text-text-muted">
                        {TASK_PRIORITY_LABELS[task.priority]} · no due date
                      </p>
                    </div>
                    <ScheduleTaskButton taskId={task.id} dueDate={targetDate} />
                  </li>
                ))}
              </ul>
              {backlogTasks.length > 20 ? (
                <p className="mt-2 text-[12px] text-text-muted">
                  Showing 20 of {backlogTasks.length} backlog tasks.{" "}
                  <Link href="/tasks?view=backlog" className="text-accent-text hover:underline">
                    Open backlog
                  </Link>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </Section>
    </Page>
  );
}
