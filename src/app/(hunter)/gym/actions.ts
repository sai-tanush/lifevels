"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { withActivity } from "@/server/admin/activity/record";
import { getDb } from "@/server/db/context";
import { GYM_STATS, WORKOUT_TYPES, quests } from "@/server/db/schema";
import {
  allocateStat,
  getDailyQuest,
  getDailyTemplate,
  getHunterTitles,
  incrementQuestRequirement,
  setHunterName,
  setHunterTitle,
  updateDailyTemplate,
} from "@/server/gamification";
import {
  addWorkoutSet,
  discardWorkout,
  finishWorkout,
  getWorkoutSets,
  removeWorkoutSet,
  startWorkout,
  WORKOUT_TEMPLATES,
  type WorkoutType,
} from "@/server/services/gym";
import {
  DISTANCE_RANGE_MESSAGE,
  DURATION_RANGE_MESSAGE,
  GYM_SET_LIMITS,
  REPS_RANGE_MESSAGE,
  WEIGHT_RANGE_MESSAGE,
} from "@/lib/gym-limits";
import { serializeQuestView, serializeSetRows, serializeWorkout } from "./serialize";
import { friendlyValidationMessage } from "@/lib/validation-messages";

function revalidateGym() {
  for (const path of ["/gym", "/gym/quest", "/gym/log", "/gym/records", "/dashboard"]) {
    revalidatePath(path);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

function setValidationMessage(error: z.ZodError): string {
  const message = error.issues[0]?.message;
  if (!message || /^Invalid input|^Too (?:big|small)/i.test(message)) {
    return "Enter numbers for the set values.";
  }
  return message;
}

export async function renameHunterAction(input: {
  name: string;
}): Promise<{ ok: boolean; error?: string }> {
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Name is required.").max(40, "Keep it under 40 characters."),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the name." }) };
  }
  try {
    await setHunterName(parsed.data.name);
    revalidateGym();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function setTitleAction(input: {
  title: string;
}): Promise<{ ok: boolean; error?: string; title?: string }> {
  const parsed = z.object({ title: z.string().trim().min(1).max(40) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose an unlocked title." };
  try {
    const { options } = await getHunterTitles();
    const match = options.find((option) => option.title === parsed.data.title);
    if (!match) return { ok: false, error: "That title is not unlocked yet." };
    await setHunterTitle(match.title);
    revalidateGym();
    return { ok: true, title: match.title };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function allocateStatAction(input: { stat: string }): Promise<{
  ok: boolean;
  error?: string;
  available: number;
  allocated: Record<string, number>;
}> {
  const parsed = z.object({ stat: z.enum(GYM_STATS) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Unknown stat.", available: 0, allocated: {} };
  try {
    const result = await allocateStat(parsed.data.stat);
    revalidateGym();
    return result;
  } catch (error) {
    return { ok: false, error: errorMessage(error), available: 0, allocated: {} };
  }
}

export async function incrementQuestAction(input: {
  questId: string;
  index: number;
  amount: number;
}): Promise<{
  ok: boolean;
  error?: string;
  view: ReturnType<typeof serializeQuestView> | null;
  cleared: boolean;
  xpGained: number;
}> {
  const parsed = z
    .object({
      questId: z.string().min(1),
      index: z.number().int().min(0).max(50),
      amount: z.number().positive("Enter an amount above 0.").max(1_000_000),
    })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: friendlyValidationMessage(parsed.error, { fallback: "Invalid increment." }),
      view: null,
      cleared: false,
      xpGained: 0,
    };
  }
  try {
    const result = await incrementQuestRequirement(
      parsed.data.questId,
      parsed.data.index,
      parsed.data.amount,
    );
    revalidateGym();
    return {
      ok: result.ok,
      error: result.error,
      view: result.view ? serializeQuestView(result.view) : null,
      cleared: result.cleared,
      xpGained: result.xpGained,
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error), view: null, cleared: false, xpGained: 0 };
  }
}

export async function decrementQuestAction(input: {
  questId: string;
  index: number;
  amount: number;
}): Promise<{
  ok: boolean;
  error?: string;
  view: ReturnType<typeof serializeQuestView> | null;
}> {
  const db = await getDb();
  const parsed = z
    .object({
      questId: z.string().min(1),
      index: z.number().int().min(0).max(50),
      amount: z.number().positive("Enter an amount above 0.").max(1_000_000),
    })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: friendlyValidationMessage(parsed.error, { fallback: "Invalid decrement." }),
      view: null,
    };
  }
  try {
    const quest = db.select().from(quests).where(eq(quests.id, parsed.data.questId)).get();
    if (!quest || quest.kind !== "daily") {
      return { ok: false, error: "Quest not found.", view: null };
    }
    if (quest.status !== "active") {
      return { ok: false, error: "Quest is already resolved.", view: null };
    }
    if (parsed.data.index >= quest.requirements.length) {
      return { ok: false, error: "Invalid requirement.", view: null };
    }
    const manual = quest.requirements.map((_, i) => {
      const value = Number(quest.manualProgress?.[i] ?? 0);
      return Number.isFinite(value) && value > 0 ? value : 0;
    });
    const current = manual[parsed.data.index] ?? 0;
    const updated = Math.max(0, Math.round((current - parsed.data.amount) * 100) / 100);
    if (updated !== current) {
      manual[parsed.data.index] = updated;
      await db
        .update(quests)
        .set({ manualProgress: manual, updatedAt: new Date() })
        .where(eq(quests.id, quest.id));
    }
    const view = await getDailyQuest(quest.date);
    revalidateGym();
    return { ok: true, view: view ? serializeQuestView(view) : null };
  } catch (error) {
    return { ok: false, error: errorMessage(error), view: null };
  }
}

export async function updateTemplateAction(input: {
  title: string;
  requirements: Array<{ exercise: string; target: number; unit: string }>;
}): Promise<{
  ok: boolean;
  error?: string;
  template?: Awaited<ReturnType<typeof getDailyTemplate>>;
}> {
  const parsed = z
    .object({
      title: z
        .string()
        .trim()
        .min(1, "Give the quest a title.")
        .max(60, "Keep it under 60 characters."),
      requirements: z
        .array(
          z.object({
            exercise: z.string().trim().min(1, "Exercise is required.").max(60),
            target: z.number().positive("Target must be above 0.").max(1_000_000),
            unit: z.string().trim().min(1).max(12),
          }),
        )
        .min(1, "Add at least one requirement.")
        .max(12, "Keep it to 12 requirements or fewer."),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the template." }) };
  }
  try {
    await updateDailyTemplate(parsed.data);
    const template = await getDailyTemplate();
    revalidateGym();
    return { ok: true, template };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function startWorkoutAction(input: { type?: string; templateKey?: string }): Promise<
  | {
      ok: true;
      workout: ReturnType<typeof serializeWorkout>;
      suggested: string[];
    }
  | { ok: false; error: string }
> {
  const parsed = z
    .object({
      type: z.string().optional(),
      templateKey: z.string().optional(),
    })
    .safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid workout." };
  try {
    const template = WORKOUT_TEMPLATES.find((item) => item.key === parsed.data.templateKey);
    const requestedType = parsed.data.type ?? template?.type ?? "strength";
    const type: WorkoutType = WORKOUT_TYPES.includes(requestedType as WorkoutType)
      ? (requestedType as WorkoutType)
      : "strength";
    const workout = await withActivity("gym.workout.started", () =>
      startWorkout({
        type: template?.type ?? type,
        notes: template?.name,
      }),
    );
    revalidateGym();
    return {
      ok: true,
      workout: serializeWorkout(workout),
      suggested: template?.exercises ?? [],
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function addSetAction(input: {
  workoutId: string;
  exerciseId: string;
  reps?: number | null;
  weightKg?: number | null;
  durationSec?: number | null;
  distanceKm?: number | null;
}): Promise<
  | {
      ok: true;
      setId: string;
      setNo: number;
      sets: ReturnType<typeof serializeSetRows>;
      prs: Array<{ metric: string; value: number; previous: number | null }>;
      xpGained: number;
      questCleared: boolean;
      dungeonsCleared: string[];
      countsForXp: boolean;
      note: string | null;
    }
  | { ok: false; error: string }
> {
  const parsed = z
    .object({
      workoutId: z.string().min(1),
      exerciseId: z.string().min(1),
      reps: z
        .number()
        .int()
        .min(GYM_SET_LIMITS.repsMin, REPS_RANGE_MESSAGE)
        .max(GYM_SET_LIMITS.repsMax, REPS_RANGE_MESSAGE)
        .nullable()
        .optional(),
      weightKg: z
        .number()
        .min(GYM_SET_LIMITS.weightMinKg, WEIGHT_RANGE_MESSAGE)
        .max(GYM_SET_LIMITS.weightMaxKg, WEIGHT_RANGE_MESSAGE)
        .nullable()
        .optional(),
      durationSec: z
        .number()
        .min(GYM_SET_LIMITS.durationMinSec, DURATION_RANGE_MESSAGE)
        .max(GYM_SET_LIMITS.durationMaxSec, DURATION_RANGE_MESSAGE)
        .nullable()
        .optional(),
      distanceKm: z
        .number()
        .min(GYM_SET_LIMITS.distanceMinKm, DISTANCE_RANGE_MESSAGE)
        .max(GYM_SET_LIMITS.distanceMaxKm, DISTANCE_RANGE_MESSAGE)
        .nullable()
        .optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: setValidationMessage(parsed.error) };
  }
  try {
    const result = await addWorkoutSet(parsed.data);
    const rows = await getWorkoutSets(parsed.data.workoutId);
    revalidateGym();
    return {
      ok: true,
      setId: result.setId,
      setNo: result.setNo,
      sets: serializeSetRows(rows),
      prs: result.prs,
      xpGained: result.xpGained,
      questCleared: result.questCleared,
      dungeonsCleared: result.dungeonsCleared,
      countsForXp: result.countsForXp,
      note: result.note,
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function removeSetAction(input: {
  workoutId: string;
  setId: string;
}): Promise<
  { ok: true; sets: ReturnType<typeof serializeSetRows> } | { ok: false; error: string }
> {
  const parsed = z
    .object({ workoutId: z.string().min(1), setId: z.string().min(1) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid set." };
  try {
    await removeWorkoutSet(parsed.data.setId);
    const rows = await getWorkoutSets(parsed.data.workoutId);
    revalidateGym();
    return { ok: true, sets: serializeSetRows(rows) };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function finishWorkoutAction(input: {
  workoutId: string;
}): Promise<
  { ok: true; summary: Awaited<ReturnType<typeof finishWorkout>> } | { ok: false; error: string }
> {
  const parsed = z.object({ workoutId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid workout." };
  try {
    const rows = await getWorkoutSets(parsed.data.workoutId);
    if (rows.length === 0) {
      return { ok: false, error: "Add at least one set before finishing." };
    }
    const summary = await withActivity("gym.logged", () => finishWorkout({ workoutId: parsed.data.workoutId }));
    revalidateGym();
    return { ok: true, summary };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function discardWorkoutAction(input: {
  workoutId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const parsed = z.object({ workoutId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid workout." };
  try {
    await discardWorkout(parsed.data.workoutId);
    revalidateGym();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
