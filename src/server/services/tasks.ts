import { and, eq, isNull, lt, ne, sql } from "drizzle-orm";
import {
  TASK_PRIORITY_ORDER,
  nextOccurrenceDate,
  parseRecurrence,
  type RecurrenceRule,
} from "@/components/planning/task-utils";
import { todayISO, type ISODate } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import { tasks, type Task, type TaskPriority, type TaskStatus } from "@/server/db/schema";
import { award } from "@/server/gamification/award";

export type TaskInput = {
  title: string;
  description?: string | null;
  goalId?: string | null;
  areaId?: string | null;
  priority?: TaskPriority;
  dueDate?: ISODate | null;
  status?: TaskStatus;
  recurrenceRule?: string | null;
};

function normalizeInput(input: TaskInput) {
  return {
    title: input.title.trim(),
    description: input.description?.trim() || null,
    goalId: input.goalId || null,
    areaId: input.areaId || null,
    priority: input.priority ?? "medium",
    dueDate: input.dueDate || null,
    status: input.status ?? "todo",
    recurrenceRule: input.recurrenceRule?.trim() || null,
  };
}

export type TaskListFilters = {
  status?: TaskStatus;
  dueOn?: ISODate;
  overdueBefore?: ISODate;
  includeCancelled?: boolean;
  search?: string;
  limit?: number;
};

/** Lists tasks for read-only surfaces (agent tools), sorted like the UI. */
export async function listTasks(filters: TaskListFilters = {}): Promise<Task[]> {
  const db = await getDb();
  const conditions = [];
  if (filters.status) conditions.push(eq(tasks.status, filters.status));
  else if (!filters.includeCancelled) conditions.push(ne(tasks.status, "cancelled"));
  if (filters.dueOn) conditions.push(eq(tasks.dueDate, filters.dueOn));
  if (filters.overdueBefore) {
    conditions.push(
      and(
        lt(tasks.dueDate, filters.overdueBefore),
        ne(tasks.status, "done"),
        ne(tasks.status, "cancelled"),
      ),
    );
  }
  const rows = await db
    .select()
    .from(tasks)
    .where(conditions.length > 0 ? and(...conditions) : undefined);
  const needle = filters.search?.trim().toLowerCase();
  const filtered = needle
    ? rows.filter((row) => row.title.toLowerCase().includes(needle))
    : rows;
  const sorted = sortTasks(filtered);
  const limit = filters.limit ?? 100;
  return sorted.slice(0, Math.max(1, limit));
}

export async function createTask(input: TaskInput): Promise<Task> {
  const db = await getDb();
  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${tasks.sortOrder}), 0)` })
    .from(tasks);
  const values = normalizeInput(input);
  const [row] = await db
    .insert(tasks)
    .values({
      ...values,
      sortOrder: Number(maxRow?.max ?? 0) + 1,
      doneAt: values.status === "done" ? new Date() : null,
    })
    .returning();
  if (row.status === "done") {
    await award({ module: "tasks", sourceId: row.id, reason: "task.done" });
  }
  return row;
}

export async function updateTask(id: string, input: TaskInput): Promise<Task | null> {
  const db = await getDb();
  const [existing] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!existing) return null;
  const values = normalizeInput(input);
  const completedNow = existing.status !== "done" && values.status === "done";
  const reopened = existing.status === "done" && values.status !== "done";
  const [row] = await db
    .update(tasks)
    .set({
      ...values,
      doneAt: completedNow ? new Date() : reopened ? null : existing.doneAt,
      updatedAt: new Date(),
    })
    .where(eq(tasks.id, id))
    .returning();
  if (row && completedNow) {
    await award({ module: "tasks", sourceId: row.id, reason: "task.done" });
    const rule = parseRecurrence(row.recurrenceRule);
    if (rule) await createNextInstance(row, rule);
  }
  return row ?? null;
}

export async function setTaskStatus(id: string, status: TaskStatus): Promise<void> {
  const db = await getDb();
  const [task] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!task || task.status === status) return;

  const completedNow = task.status !== "done" && status === "done";
  const reopened = task.status === "done" && status !== "done";
  await db
    .update(tasks)
    .set({
      status,
      doneAt: completedNow ? new Date() : reopened ? null : task.doneAt,
      updatedAt: new Date(),
    })
    .where(eq(tasks.id, id));

  if (completedNow) {
    await award({ module: "tasks", sourceId: task.id, reason: "task.done" });
    const rule = parseRecurrence(task.recurrenceRule);
    if (rule) await createNextInstance(task, rule);
  }
}

export async function toggleTaskDone(id: string, done: boolean): Promise<void> {
  await setTaskStatus(id, done ? "done" : "todo");
}

export async function deleteTask(id: string): Promise<Task | null> {
  const db = await getDb();
  const [row] = await db.delete(tasks).where(eq(tasks.id, id)).returning();
  return row ?? null;
}

export type TaskRestoreInput = {
  id: string;
  title: string;
  description: string | null;
  goalId: string | null;
  areaId: string | null;
  priority: TaskPriority;
  dueDate: ISODate | null;
  status: TaskStatus;
  recurrenceRule: string | null;
  sortOrder: number;
  doneAt: Date | null;
};

export async function restoreTask(input: TaskRestoreInput): Promise<void> {
  const db = await getDb();
  await db
    .insert(tasks)
    .values({
      id: input.id,
      title: input.title,
      description: input.description,
      goalId: input.goalId,
      areaId: input.areaId,
      priority: input.priority,
      dueDate: input.dueDate,
      status: input.status,
      recurrenceRule: input.recurrenceRule,
      sortOrder: input.sortOrder,
      doneAt: input.doneAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
}

export async function setTaskDueDate(id: string, dueDate: ISODate | null): Promise<void> {
  const db = await getDb();
  await db.update(tasks).set({ dueDate, updatedAt: new Date() }).where(eq(tasks.id, id));
}

export async function createNextInstance(task: Task, rule: RecurrenceRule): Promise<Task | null> {
  const db = await getDb();
  const base = task.dueDate ?? todayISO();
  const dueDate = nextOccurrenceDate(rule, base);

  const duplicate = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.title, task.title),
        eq(tasks.dueDate, dueDate),
        task.recurrenceRule
          ? eq(tasks.recurrenceRule, task.recurrenceRule)
          : isNull(tasks.recurrenceRule),
      ),
    )
    .limit(1);
  if (duplicate.length > 0) return null;

  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${tasks.sortOrder}), 0)` })
    .from(tasks);
  const [row] = await db
    .insert(tasks)
    .values({
      title: task.title,
      description: task.description,
      goalId: task.goalId,
      areaId: task.areaId,
      priority: task.priority,
      dueDate,
      status: "todo",
      recurrenceRule: task.recurrenceRule,
      sortOrder: Number(maxRow?.max ?? 0) + 1,
    })
    .returning();
  return row ?? null;
}

export function sortTasks(list: Task[]): Task[] {
  return [...list].sort((a, b) => {
    const doneA = a.status === "done" ? 1 : 0;
    const doneB = b.status === "done" ? 1 : 0;
    if (doneA !== doneB) return doneA - doneB;
    const priority = TASK_PRIORITY_ORDER[a.priority] - TASK_PRIORITY_ORDER[b.priority];
    if (priority !== 0) return priority;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return a.sortOrder - b.sortOrder;
  });
}
