"use client";

import * as React from "react";
import { areaColorVar } from "@/lib/area-colors";
import { relativeDayLabel, todayISO } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { BoardView, type BoardColumn } from "@/components/lifeos/board-view";
import type { Task, TaskStatus } from "@/server/db/schema";
import {
  TaskCheckbox,
  TaskStatusControls,
  type AreaOption,
  type GoalOption,
} from "./task-controls";
import { TASK_PRIORITY_LABELS } from "./task-utils";

const COLUMNS: Array<{ status: TaskStatus; label: string }> = [
  { status: "todo", label: "To do" },
  { status: "in_progress", label: "Doing" },
  { status: "done", label: "Done" },
];

export function TaskBoard({
  tasks,
  goals,
  areas,
}: {
  tasks: Task[];
  goals: GoalOption[];
  areas: AreaOption[];
}) {
  const today = todayISO();

  const byStatus = new Map<TaskStatus, Task[]>();
  for (const column of COLUMNS) byStatus.set(column.status, []);
  for (const task of tasks) {
    const list = byStatus.get(task.status);
    if (list) list.push(task);
  }
  const doneList = byStatus.get("done") ?? [];
  doneList.sort((a, b) => (b.doneAt?.getTime() ?? 0) - (a.doneAt?.getTime() ?? 0));

  const columns: BoardColumn<Task>[] = COLUMNS.map((column) => ({
    key: column.status,
    label: column.label,
    items: byStatus.get(column.status) ?? [],
    emptyLabel: "No tasks here.",
    getItemKey: (task) => task.id,
    renderItem: (task) => {
      const done = task.status === "done";
      const goal = goals.find((option) => option.id === task.goalId);
      const area = areas.find((option) => option.id === task.areaId);
      const overdue = Boolean(
        task.dueDate && !done && task.status !== "cancelled" && task.dueDate < today,
      );
      return (
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5">
            <TaskCheckbox taskId={task.id} done={done} priority={task.priority} title={task.title} />
          </span>
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "line-clamp-2 break-words text-[14px] leading-snug",
                done ? "text-text-muted line-through" : "text-text",
              )}
            >
              {task.title}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-text-muted">
              <span
                className={cn(
                  !done && task.priority === "urgent" && "text-danger",
                  !done && task.priority === "high" && "text-warning",
                )}
              >
                {TASK_PRIORITY_LABELS[task.priority]}
              </span>
              {task.dueDate ? (
                <span className={cn(overdue && "text-danger")}>
                  {relativeDayLabel(task.dueDate, today)}
                </span>
              ) : null}
              {goal ? <span className="max-w-[150px] truncate">{goal.title}</span> : null}
              {area ? (
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: areaColorVar(area.color) }}
                    aria-hidden="true"
                  />
                  {area.name}
                </span>
              ) : null}
            </div>
          </div>
          <div className="shrink-0">
            <TaskStatusControls task={task} />
          </div>
        </div>
      );
    },
  }));

  return (
    <BoardView
      columns={columns}
      ariaLabel="Task board"
      itemClassName="px-1.5 py-2.5"
    />
  );
}
