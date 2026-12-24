"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { withActivity } from "@/server/admin/activity/record";
import {
  createTask,
  deleteTask,
  restoreTask,
  setTaskDueDate,
  setTaskStatus,
  toggleTaskDone,
  updateTask,
} from "@/server/services/tasks";
import { friendlyValidationMessage } from "@/lib/validation-messages";

function revalidatePlanning() {
  revalidatePath("/tasks");
  revalidatePath("/dashboard");
  revalidatePath("/today");
  revalidatePath("/daily/[date]", "page");
  revalidatePath("/goals");
  revalidatePath("/goals/[id]", "page");
  revalidatePath("/goals/week");
}

const optionalDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal(""));

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
const statusSchema = z.enum(["todo", "in_progress", "done", "cancelled"]);

const taskFormSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1, "Add a title.").max(200, "Keep it under 200 characters."),
  description: z.string().trim().max(2000).optional(),
  goalId: z.string().optional(),
  areaId: z.string().optional(),
  priority: prioritySchema.default("medium"),
  dueDate: optionalDate,
  status: statusSchema.default("todo"),
  recurrenceRule: z.string().trim().max(120).optional(),
});

function emptyToNull(value: string | undefined): string | null {
  return value && value.length > 0 ? value : null;
}

export async function saveTaskAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = {
    id: String(formData.get("id") ?? "") || undefined,
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    goalId: String(formData.get("goalId") ?? ""),
    areaId: String(formData.get("areaId") ?? ""),
    priority: String(formData.get("priority") ?? "medium"),
    dueDate: String(formData.get("dueDate") ?? ""),
    status: String(formData.get("status") ?? "todo"),
    recurrenceRule: String(formData.get("recurrenceRule") ?? ""),
  };
  const parsed = taskFormSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the task details." }) };
  }

  const data = parsed.data;
  const input = {
    title: data.title,
    description: emptyToNull(data.description),
    goalId: emptyToNull(data.goalId),
    areaId: emptyToNull(data.areaId),
    priority: data.priority,
    dueDate: emptyToNull(data.dueDate),
    status: data.status,
    recurrenceRule: emptyToNull(data.recurrenceRule),
  };

  try {
    if (data.id) {
      const updated = await withActivity("task.updated", () => updateTask(data.id!, input));
      if (!updated) return { error: "That task no longer exists." };
    } else {
      await withActivity("task.created", () => createTask(input));
    }
  } catch {
    return { error: "Could not save the task. Try again." };
  }
  revalidatePlanning();
  return { success: data.id ? "Saved." : "Task added." };
}

const quickAddSchema = z.object({
  title: z.string().trim().min(1, "Add a title.").max(200, "Keep it under 200 characters."),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  goalId: z.string().nullish(),
  areaId: z.string().nullish(),
  priority: prioritySchema.optional(),
});

export type QuickAddResult = { ok: true; id: string } | { error: string };

export async function quickAddTaskAction(input: {
  title: string;
  dueDate?: string | null;
  goalId?: string | null;
  areaId?: string | null;
  priority?: "low" | "medium" | "high" | "urgent";
}): Promise<QuickAddResult> {
  const parsed = quickAddSchema.safeParse(input);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the task." }) };
  }
  try {
    const task = await withActivity("task.created", () =>
      createTask({
        title: parsed.data.title,
        dueDate: parsed.data.dueDate ?? null,
        goalId: parsed.data.goalId ?? null,
        areaId: parsed.data.areaId ?? null,
        priority: parsed.data.priority ?? "medium",
      }),
    );
    revalidatePlanning();
    return { ok: true, id: task.id };
  } catch {
    return { error: "Could not add the task. Try again." };
  }
}

export async function toggleTaskAction(
  id: string,
  done: boolean,
): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing task." };
  try {
    await withActivity(done ? "task.completed" : "task.updated", () => toggleTaskDone(id, done));
    revalidatePlanning();
    return { ok: true };
  } catch {
    return { error: "Could not update the task." };
  }
}

export async function setTaskStatusAction(
  id: string,
  status: "todo" | "in_progress" | "done" | "cancelled",
): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing task." };
  try {
    await withActivity(status === "done" ? "task.completed" : "task.updated", () => setTaskStatus(id, status));
    revalidatePlanning();
    return { ok: true };
  } catch {
    return { error: "Could not move the task." };
  }
}

export type UndoTaskPayload = {
  id: string;
  title: string;
  description: string | null;
  goalId: string | null;
  areaId: string | null;
  priority: "low" | "medium" | "high" | "urgent";
  dueDate: string | null;
  status: "todo" | "in_progress" | "done" | "cancelled";
  recurrenceRule: string | null;
  sortOrder: number;
  doneAt: number | null;
};

export async function deleteTaskAction(
  id: string,
): Promise<{ ok?: true; error?: string; data?: { task: UndoTaskPayload } }> {
  if (!id) return { error: "Missing task." };
  try {
    const row = await withActivity("task.deleted", () => deleteTask(id));
    revalidatePlanning();
    return {
      ok: true,
      data: row
        ? {
            task: {
              id: row.id,
              title: row.title,
              description: row.description,
              goalId: row.goalId,
              areaId: row.areaId,
              priority: row.priority,
              dueDate: row.dueDate,
              status: row.status,
              recurrenceRule: row.recurrenceRule,
              sortOrder: row.sortOrder,
              doneAt: row.doneAt ? row.doneAt.getTime() : null,
            },
          }
        : undefined,
    };
  } catch {
    return { error: "Could not delete the task." };
  }
}

export async function restoreTaskAction(
  payload: UndoTaskPayload,
): Promise<{ ok?: true; error?: string }> {
  if (!payload?.id) return { error: "Missing task." };
  try {
    await restoreTask({
      id: payload.id,
      title: payload.title,
      description: payload.description,
      goalId: payload.goalId,
      areaId: payload.areaId,
      priority: payload.priority,
      dueDate: payload.dueDate,
      status: payload.status,
      recurrenceRule: payload.recurrenceRule,
      sortOrder: payload.sortOrder,
      doneAt: payload.doneAt ? new Date(payload.doneAt) : null,
    });
    revalidatePlanning();
    return { ok: true };
  } catch {
    return { error: "Could not restore the task." };
  }
}

export async function scheduleTaskAction(
  id: string,
  dueDate: string,
): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing task." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return { error: "Invalid date." };
  try {
    await withActivity("task.updated", () => setTaskDueDate(id, dueDate));
    revalidatePlanning();
    return { ok: true };
  } catch {
    return { error: "Could not schedule the task." };
  }
}
