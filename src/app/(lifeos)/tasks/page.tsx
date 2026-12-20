import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { ListChecks } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { addDays, formatDateWithWeekday, formatWeekday, todayISO } from "@/lib/dates";
import { db } from "@/server/db/client";
import { areas, goals, tasks, type Task } from "@/server/db/schema";
import { sortTasks } from "@/server/services/tasks";
import { QuickAddTask, TaskRow } from "@/components/planning/task-controls";
import { TaskBoard } from "@/components/planning/task-board";
import { NewTaskPanel } from "@/components/planning/task-form";

export const metadata: Metadata = { title: "Tasks" };

const VIEWS = [
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "backlog", label: "Backlog" },
  { value: "board", label: "Board" },
] as const;

type TaskView = (typeof VIEWS)[number]["value"];

type TasksSearchParams = { view?: string };

function parseView(value: string | undefined): TaskView {
  return VIEWS.some((view) => view.value === value) ? (value as TaskView) : "today";
}

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<TasksSearchParams>;
}) {
  const params = await searchParams;
  const view = parseView(params.view);
  const today = todayISO();

  const [taskRows, goalRows, areaRows] = await Promise.all([
    db.select().from(tasks).orderBy(asc(tasks.sortOrder), asc(tasks.createdAt)),
    db
      .select({ id: goals.id, title: goals.title })
      .from(goals)
      .orderBy(asc(goals.sortOrder), asc(goals.periodStart)),
    db
      .select({ id: areas.id, name: areas.name, color: areas.color })
      .from(areas)
      .orderBy(asc(areas.sortOrder), asc(areas.name)),
  ]);

  const goalOptions = goalRows.map((goal) => ({ id: goal.id, title: goal.title }));
  const areaOptions = areaRows.map((area) => ({
    id: area.id,
    name: area.name,
    color: area.color,
  }));

  const todayTasks = sortTasks(
    taskRows.filter((task) => task.dueDate === today && task.status !== "cancelled"),
  );
  const overdueTasks = sortTasks(
    taskRows.filter(
      (task) =>
        task.dueDate !== null &&
        task.dueDate < today &&
        task.status !== "done" &&
        task.status !== "cancelled",
    ),
  );
  const futureTasks = taskRows.filter(
    (task) =>
      task.dueDate !== null &&
      task.dueDate > today &&
      task.status !== "done" &&
      task.status !== "cancelled",
  );
  const upcomingGroupDates = [...new Set(futureTasks.map((task) => task.dueDate as string))].sort();
  const upcomingGroups = upcomingGroupDates.map((date) => ({
    date,
    tasks: sortTasks(futureTasks.filter((task) => task.dueDate === date)),
  }));
  const backlogTasks = sortTasks(
    taskRows.filter(
      (task) =>
        !task.dueDate && task.status !== "done" && task.status !== "cancelled",
    ),
  );
  const boardTasks: Task[] = taskRows.filter((task) => task.status !== "cancelled");

  const dueTodayOpen = todayTasks.filter((task) => task.status !== "done").length;
  const futureCount = futureTasks.length;

  return (
    <Page>
      <PageHeader
        icon={ListChecks}
        title="Tasks"
        description="Everything to do, linked to goals and areas. Work from Today, look ahead, or pull from the backlog."
      />

      <nav
        aria-label="Task views"
        className="mb-5 flex flex-wrap items-center gap-1"
      >
        {VIEWS.map((entry) => {
          const active = entry.value === view;
          return (
            <Link
              key={entry.value}
              href={`/tasks?view=${entry.value}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150 ease-out md:h-8",
                active
                  ? "bg-bg-muted text-text"
                  : "text-text-muted hover:bg-bg-subtle hover:text-text",
              )}
            >
              {entry.label}
            </Link>
          );
        })}
      </nav>

      <div className="mb-6">
        <NewTaskPanel
          goals={goalOptions}
          areas={areaOptions}
          defaultDueDate={view === "today" ? today : null}
        />
      </div>

      {view === "today" ? (
        <>
          {overdueTasks.length > 0 ? (
            <Section
              title="Overdue"
              description={`${overdueTasks.length} open task${
                overdueTasks.length === 1 ? "" : "s"
              } from earlier days.`}
            >
              <ul>
                {overdueTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    goals={goalOptions}
                    areas={areaOptions}
                  />
                ))}
              </ul>
            </Section>
          ) : null}

          <Section
            title="Due today"
            description={`${dueTodayOpen} open · ${todayTasks.length} total · ${formatDateWithWeekday(
              today,
            )}`}
          >
            <div className="space-y-4">
              <QuickAddTask
                today={today}
                defaultDueDate={today}
                placeholder="Add a task for today, then press Enter"
              />
              {todayTasks.length === 0 ? (
                <EmptyState
                  icon={ListChecks}
                  title="No tasks due today."
                  action={
                    <Button asChild variant="outline" size="sm">
                      <Link href="/tasks?view=upcoming">Look ahead</Link>
                    </Button>
                  }
                />
              ) : (
                <ul>
                  {todayTasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      goals={goalOptions}
                      areas={areaOptions}
                    />
                  ))}
                </ul>
              )}
            </div>
          </Section>
        </>
      ) : null}

      {view === "upcoming" ? (
        <Section
          title="Upcoming"
          description={
            futureCount === 0
              ? "Tasks with a future due date, grouped by day."
              : `${futureCount} task${futureCount === 1 ? "" : "s"} scheduled ahead.`
          }
        >
          <div className="space-y-4">
            <QuickAddTask
              today={today}
              defaultDueDate={null}
              placeholder="Add a task — try 'Pay rent tomorrow' or 'Review fri'"
            />
            {upcomingGroups.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="Nothing scheduled ahead."
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link href="/tasks?view=today">Back to today</Link>
                  </Button>
                }
              />
            ) : (
              <div className="space-y-7">
                {upcomingGroups.map((group) => {
                  const label =
                    group.date === addDays(today, 1)
                      ? `Tomorrow · ${formatWeekday(group.date, "short")}`
                      : formatDateWithWeekday(group.date);
                  return (
                    <div key={group.date}>
                      <h3 className="mb-1 flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-medium text-text">{label}</span>
                        <span className="text-[11.5px] tabular-nums text-text-muted">
                          {group.tasks.length} task{group.tasks.length === 1 ? "" : "s"}
                        </span>
                      </h3>
                      <ul>
                        {group.tasks.map((task) => (
                          <TaskRow
                            key={task.id}
                            task={task}
                            goals={goalOptions}
                            areas={areaOptions}
                          />
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Section>
      ) : null}

      {view === "backlog" ? (
        <Section
          title="Backlog"
          description={
            backlogTasks.length === 0
              ? "Tasks without a due date live here until you schedule them."
              : `${backlogTasks.length} task${backlogTasks.length === 1 ? "" : "s"} without a due date.`
          }
        >
          <div className="space-y-4">
            <QuickAddTask
              today={today}
              defaultDueDate={null}
              placeholder="Add to backlog, then press Enter"
            />
            {backlogTasks.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="Backlog is clear."
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link href="/goals/week">Plan the week</Link>
                  </Button>
                }
              />
            ) : (
              <ul>
                {backlogTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    goals={goalOptions}
                    areas={areaOptions}
                  />
                ))}
              </ul>
            )}
          </div>
        </Section>
      ) : null}

      {view === "board" ? (
        <Section
          title="Board"
          description="Move tasks across To do, Doing and Done. Checking a task completes it."
        >
          {boardTasks.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="No tasks on the board yet."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href="/tasks?view=today">Open Today</Link>
                </Button>
              }
            />
          ) : (
            <TaskBoard tasks={boardTasks} goals={goalOptions} areas={areaOptions} />
          )}
        </Section>
      ) : null}
    </Page>
  );
}
