import { z } from "zod";
import { paiseToRupees } from "@/lib/money";
import { listTransactions } from "@/server/services/finance";
import {
  createTask,
  deleteTask,
  listTasks,
  setTaskDueDate,
  setTaskStatus,
  type TaskInput,
} from "@/server/services/tasks";
import { getDailyPageData } from "@/server/services/daily";
import { ToolError } from "../errors";
import { resolveAgentDate, resolveOptionalAgentDate } from "../dates";
import { resolveNamed } from "../names";
import { AGENT_SCOPES as ALL_AGENT_SCOPES } from "@/lib/agent-scopes";
import { defineTool } from "../registry";

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
const statusSchema = z.enum(["todo", "in_progress", "done", "cancelled"]);
const dateInput = z.string().trim().max(20);

function taskView(task: {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  description?: string | null;
}) {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate,
    ...(task.description !== undefined ? { description: task.description } : {}),
  };
}

async function resolveTask(query: string) {
  const tasks = await listTasks({ includeCancelled: false, limit: 1000 });
  const open = tasks.filter((task) => task.status === "todo" || task.status === "in_progress");
  return resolveNamed(open, query, {
    field: "task",
    getName: (task) => task.title,
    getId: (task) => task.id,
    getLabel: (task) =>
      `${task.title} (${task.status}${task.dueDate ? `, due ${task.dueDate}` : ""})`,
    allowFuzzy: true,
  });
}

function normalizedTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

async function assertNoDuplicateOpenTask(title: string): Promise<void> {
  const tasks = await listTasks({ includeCancelled: false, limit: 1000 });
  const target = normalizedTitle(title);
  const duplicate = tasks.find(
    (task) =>
      (task.status === "todo" || task.status === "in_progress") &&
      normalizedTitle(task.title) === target,
  );
  if (duplicate) {
    throw new ToolError(
      `An open task titled "${duplicate.title}" already exists. Tell the user instead of adding a duplicate.`,
    );
  }
}

export const listTodayTool = defineTool<Record<string, never>>({
  name: "list_today",
  description: "Today's tasks due and overdue, habits, journal, wins and spend (allowed scopes only).",
  scope: ["tasks:read", "habits:read", "journal:read", "money:read"],
  risk: "read",
  input: z.object({}).strict(),
  async run(_input, context) {
    const scopes = new Set(context.scopes ?? ALL_AGENT_SCOPES);
    const allowed = {
      tasks: scopes.has("tasks:read"),
      habits: scopes.has("habits:read"),
      journal: scopes.has("journal:read"),
      money: scopes.has("money:read"),
    };
    const omitted = (Object.keys(allowed) as Array<keyof typeof allowed>).filter(
      (area) => !allowed[area],
    );
    const needsDay = allowed.habits || allowed.journal;
    const [day, dueTasks, overdueTasks, spendRows] = await Promise.all([
      needsDay ? getDailyPageData(context.today) : Promise.resolve(null),
      allowed.tasks ? listTasks({ dueOn: context.today, limit: 200 }) : Promise.resolve(null),
      allowed.tasks ? listTasks({ overdueBefore: context.today, limit: 200 }) : Promise.resolve(null),
      allowed.money
        ? listTransactions({ date: context.today, type: "expense", limit: 500 })
        : Promise.resolve(null),
    ]);

    const result: Record<string, unknown> = {
      date: context.today,
      timezone: context.timezone,
      omitted,
    };
    if (allowed.tasks) {
      result.tasks = (dueTasks ?? []).map(taskView);
      result.overdue = (overdueTasks ?? []).map(taskView);
    }
    if (allowed.habits) {
      result.habits = (day?.habits ?? []).map(({ tracker, log }) => ({
        id: tracker.id,
        name: tracker.name,
        kind: tracker.kind,
        unit: tracker.unit,
        loggedToday: Boolean(log && log.value > 0),
        todayValue: log?.value ?? 0,
      }));
    }
    if (allowed.journal) {
      const journal = day?.entry?.journal?.trim() ?? "";
      result.journal = { written: journal.length > 0, characters: journal.length };
      result.wins = (day?.wins ?? []).map((win) => ({ id: win.id, text: win.text }));
    }
    if (allowed.money) {
      const rows = spendRows ?? [];
      const spentPaise = rows.reduce((total, row) => total + row.amountPaise, 0);
      result.spend = {
        todayPaise: spentPaise,
        todayRupees: paiseToRupees(spentPaise),
        transactionCount: rows.length,
      };
    }
    return { result };
  },
});

export const listTasksTool = defineTool<{
  status?: "todo" | "in_progress" | "done" | "cancelled";
  dueDate?: string;
  overdue?: boolean;
  search?: string;
  limit?: number;
}>({
  name: "list_tasks",
  description: "List tasks by status, due date, overdue or title search.",
  scope: "tasks:read",
  risk: "read",
  input: z.object({
    status: statusSchema.optional(),
    dueDate: dateInput.optional(),
    overdue: z.boolean().optional(),
    search: z.string().trim().max(100).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
  async run(input, context) {
    const rows = await listTasks({
      status: input.status,
      dueOn: input.dueDate ? resolveAgentDate(input.dueDate, context, "dueDate") : undefined,
      overdueBefore: input.overdue ? context.today : undefined,
      search: input.search,
      limit: input.limit ?? 50,
    });
    return {
      result: {
        count: rows.length,
        tasks: rows.map(taskView),
      },
    };
  },
});

export const addTaskTool = defineTool<{
  title: string;
  dueDate?: string | null;
  priority?: "low" | "medium" | "high" | "urgent";
  description?: string;
}>({
  name: "add_task",
  description: "Propose a task: title required; optional due date and priority.",
  scope: "tasks:write",
  risk: "write",
  input: z.object({
    title: z.string().trim().min(1, "Add a title.").max(200, "Keep the title under 200 characters."),
    dueDate: dateInput.nullish(),
    priority: prioritySchema.optional(),
    description: z.string().trim().max(2000).optional(),
  }),
  async preview(input, context) {
    const dueDate = resolveOptionalAgentDate(input.dueDate, context, "dueDate");
    await assertNoDuplicateOpenTask(input.title);
    return {
      title: `Add task: ${input.title}`,
      lines: [
        `Title: ${input.title}`,
        `Due: ${dueDate ?? "No due date"}`,
        `Priority: ${input.priority ?? "medium"}`,
        ...(input.description ? [`Notes: ${input.description}`] : []),
      ],
      risk: "write",
    };
  },
  async run(input, context) {
    const dueDate = resolveOptionalAgentDate(input.dueDate, context, "dueDate");
    await assertNoDuplicateOpenTask(input.title);
    const values: TaskInput = {
      title: input.title,
      description: input.description ?? null,
      dueDate,
      priority: input.priority ?? "medium",
      status: "todo",
    };
    const task = await createTask(values);
    return {
      result: taskView(task),
      undo: { taskId: task.id },
    };
  },
  async undo(undoData) {
    const { taskId } = undoData as { taskId: string };
    const deleted = await deleteTask(taskId);
    if (!deleted) throw new ToolError("That task no longer exists.");
  },
});

export const completeTaskTool = defineTool<{ task: string }>({
  name: "complete_task",
  description: "Propose marking an open task done by fuzzy title.",
  scope: "tasks:write",
  risk: "write",
  input: z.object({
    task: z.string().trim().min(1, "Name the task.").max(200),
  }),
  async preview(input) {
    const task = await resolveTask(input.task);
    if (task.status === "done") throw new ToolError("That task is already done.");
    if (task.status === "cancelled") throw new ToolError("That task is cancelled.");
    return {
      title: `Complete task: ${task.title}`,
      lines: [`Task: ${task.title}`, `Status: ${task.status} → done`],
      risk: "write",
    };
  },
  async run(input) {
    const task = await resolveTask(input.task);
    if (task.status === "done") throw new ToolError("That task is already done.");
    if (task.status === "cancelled") throw new ToolError("That task is cancelled.");
    await setTaskStatus(task.id, "done");
    return {
      result: { id: task.id, title: task.title, status: "done", previousStatus: task.status },
      undo: { taskId: task.id, previousStatus: task.status },
    };
  },
  async undo(undoData) {
    const { taskId, previousStatus } = undoData as {
      taskId: string;
      previousStatus: "todo" | "in_progress" | "done" | "cancelled";
    };
    const rows = await listTasks({ includeCancelled: true, limit: 10000 });
    if (!rows.some((row) => row.id === taskId)) throw new ToolError("That task no longer exists.");
    await setTaskStatus(taskId, previousStatus);
  },
});

export const rescheduleTaskTool = defineTool<{ task: string; dueDate: string }>({
  name: "reschedule_task",
  description: "Propose changing an open task's due date.",
  scope: "tasks:write",
  risk: "write",
  input: z.object({
    task: z.string().trim().min(1, "Name the task.").max(200),
    dueDate: dateInput.min(1, "Choose a due date."),
  }),
  async preview(input, context) {
    const task = await resolveTask(input.task);
    const dueDate = resolveAgentDate(input.dueDate, context, "dueDate");
    return {
      title: `Reschedule task: ${task.title}`,
      lines: [`Task: ${task.title}`, `Due: ${task.dueDate ?? "none"} → ${dueDate}`],
      risk: "write",
    };
  },
  async run(input, context) {
    const task = await resolveTask(input.task);
    const dueDate = resolveAgentDate(input.dueDate, context, "dueDate");
    await setTaskDueDate(task.id, dueDate);
    return {
      result: {
        id: task.id,
        title: task.title,
        previousDueDate: task.dueDate,
        dueDate,
      },
      undo: { taskId: task.id, previousDueDate: task.dueDate },
    };
  },
  async undo(undoData) {
    const { taskId, previousDueDate } = undoData as {
      taskId: string;
      previousDueDate: string | null;
    };
    const rows = await listTasks({ includeCancelled: true, limit: 10000 });
    if (!rows.some((row) => row.id === taskId)) throw new ToolError("That task no longer exists.");
    await setTaskDueDate(taskId, previousDueDate);
  },
});
