"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { withActivity } from "@/server/admin/activity/record";
import { getDb } from "@/server/db/context";
import { goals, type GoalStatus } from "@/server/db/schema";
import {
  createGoal,
  deleteGoal,
  setGoalManualProgress,
  setGoalStatus,
  updateGoal,
} from "@/server/services/goals";
import { GOAL_LEVEL_RANK } from "@/components/planning/goal-periods";
import { friendlyValidationMessage } from "@/lib/validation-messages";

function revalidatePlanning() {
  revalidatePath("/goals");
  revalidatePath("/goals/[id]", "page");
  revalidatePath("/goals/week");
  revalidatePath("/dashboard");
  revalidatePath("/tasks");
  revalidatePath("/analytics");
}

const goalLevelSchema = z.enum(["year", "quarter", "month", "week"]);
const goalStatusSchema = z.enum(["active", "completed", "paused", "archived"]);

const goalFormSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1, "Add a title.").max(200, "Keep it under 200 characters."),
  description: z.string().trim().max(2000).optional(),
  areaId: z.string().optional(),
  level: goalLevelSchema,
  parentId: z.string().optional(),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date."),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick an end date."),
  status: goalStatusSchema.default("active"),
  targetValue: z.string().optional(),
  unit: z.string().trim().max(24).optional(),
  metricSource: z.string().trim().max(120).optional(),
  manualProgress: z.string().optional(),
});

function parseNumber(value: string | undefined): number | null {
  if (!value || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function saveGoalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const raw = {
    id: String(formData.get("id") ?? "") || undefined,
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    areaId: String(formData.get("areaId") ?? ""),
    level: String(formData.get("level") ?? "year"),
    parentId: String(formData.get("parentId") ?? ""),
    periodStart: String(formData.get("periodStart") ?? ""),
    periodEnd: String(formData.get("periodEnd") ?? ""),
    status: String(formData.get("status") ?? "active"),
    targetValue: String(formData.get("targetValue") ?? ""),
    unit: String(formData.get("unit") ?? ""),
    metricSource: String(formData.get("metricSource") ?? ""),
    manualProgress: String(formData.get("manualProgress") ?? "0"),
  };
  const parsed = goalFormSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the goal details." }) };
  }

  const data = parsed.data;
  if (data.periodEnd < data.periodStart) {
    return { error: "The end date must be after the start date." };
  }
  if (data.metricSource && parseNumber(data.targetValue) === null) {
    return { error: "Metric goals need a target value." };
  }

  let areaId = data.areaId || null;
  if (data.parentId) {
    if (data.id && data.parentId === data.id) {
      return { error: "A goal cannot be its own parent." };
    }
    const [parent] = await db
      .select()
      .from(goals)
      .where(eq(goals.id, data.parentId))
      .limit(1);
    if (!parent) return { error: "That parent goal no longer exists." };
    if (GOAL_LEVEL_RANK[parent.level] >= GOAL_LEVEL_RANK[data.level]) {
      return { error: "A parent must be a higher level than the goal." };
    }
    if (!areaId) areaId = parent.areaId;
  }

  const input = {
    title: data.title,
    description: data.description || null,
    areaId,
    level: data.level,
    parentId: data.parentId || null,
    periodStart: data.periodStart,
    periodEnd: data.periodEnd,
    status: data.status,
    targetValue: parseNumber(data.targetValue),
    unit: data.unit || null,
    metricSource: data.metricSource || null,
    manualProgress: parseNumber(data.manualProgress) ?? 0,
  };

  try {
    if (data.id) {
      const updated = await withActivity("goal.updated", () => updateGoal(data.id!, input));
      if (!updated) return { error: "That goal no longer exists." };
    } else {
      await withActivity("goal.created", () => createGoal(input));
    }
  } catch {
    return { error: "Could not save the goal. Try again." };
  }
  revalidatePlanning();
  return { success: data.id ? "Saved." : "Goal added." };
}

export async function setGoalStatusAction(
  id: string,
  status: GoalStatus,
): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing goal." };
  try {
    await withActivity(status === "completed" ? "goal.completed" : "goal.updated", () => setGoalStatus(id, status));
    revalidatePlanning();
    return { ok: true };
  } catch {
    return { error: "Could not update the goal." };
  }
}

export async function setGoalProgressAction(
  id: string,
  progress: number,
): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing goal." };
  try {
    await withActivity("goal.updated", () => setGoalManualProgress(id, progress));
    revalidatePlanning();
    return { ok: true };
  } catch {
    return { error: "Could not update progress." };
  }
}

export async function deleteGoalAction(id: string): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing goal." };
  try {
    await withActivity("goal.deleted", () => deleteGoal(id));
    revalidatePlanning();
    return { ok: true };
  } catch {
    return { error: "Could not delete the goal." };
  }
}
