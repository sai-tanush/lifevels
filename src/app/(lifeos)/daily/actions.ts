"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withActivity } from "@/server/admin/activity/record";
import { addWin, deleteWin, saveDailyEntry, setTrackerLogValue } from "@/server/services/daily";
import { friendlyValidationMessage } from "@/lib/validation-messages";

function revalidateDaily(date: string) {
  revalidatePath("/today");
  revalidatePath("/daily");
  revalidatePath(`/daily/${date}`);
  revalidatePath("/daily/[date]", "page");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
  revalidatePath("/goals");
  revalidatePath("/goals/[id]", "page");
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const top3Schema = z.object({
  date: dateSchema,
  items: z.array(z.string().max(200)).max(3),
});

export async function saveTop3Action(
  date: string,
  items: string[],
): Promise<{ ok?: true; error?: string }> {
  const parsed = top3Schema.safeParse({ date, items });
  if (!parsed.success) return { error: "Could not save the top three." };
  try {
    await withActivity("today.saved", () => saveDailyEntry(parsed.data.date, { top3: parsed.data.items }));
    revalidateDaily(parsed.data.date);
    return { ok: true };
  } catch {
    return { error: "Could not save the top three." };
  }
}

const journalSchema = z.object({
  date: dateSchema,
  journal: z.string().max(20000),
});

export async function saveJournalAction(
  date: string,
  journal: string,
): Promise<{ ok?: true; error?: string }> {
  const parsed = journalSchema.safeParse({ date, journal });
  if (!parsed.success) return { error: "Could not save the journal." };
  try {
    await withActivity("journal.saved", () => saveDailyEntry(parsed.data.date, { journal: parsed.data.journal }));
    revalidateDaily(parsed.data.date);
    return { ok: true };
  } catch {
    return { error: "Could not save the journal." };
  }
}

const reflectionSchema = z.object({
  date: dateSchema,
  mood: z.number().int().min(1).max(5).nullable(),
  energy: z.number().int().min(1).max(5).nullable(),
});

export async function saveReflectionAction(
  date: string,
  mood: number | null,
  energy: number | null,
): Promise<{ ok?: true; error?: string }> {
  const parsed = reflectionSchema.safeParse({ date, mood, energy });
  if (!parsed.success) return { error: "Could not save the check-in." };
  try {
    await withActivity("reflection.saved", () =>
      saveDailyEntry(parsed.data.date, {
        mood: parsed.data.mood,
        energy: parsed.data.energy,
      }),
    );
    revalidateDaily(parsed.data.date);
    return { ok: true };
  } catch {
    return { error: "Could not save the check-in." };
  }
}

const winSchema = z.object({
  date: dateSchema,
  text: z.string().trim().min(1, "Add a win.").max(300, "Keep it short."),
  areaId: z.string().nullish(),
});

export type AddWinResult = { ok: true; id: string; text: string } | { error: string };

export async function addWinAction(input: {
  date: string;
  text: string;
  areaId?: string | null;
}): Promise<AddWinResult> {
  const parsed = winSchema.safeParse(input);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Could not add the win." }) };
  }
  try {
    const win = await withActivity("win.added", () => addWin(parsed.data.date, parsed.data.text, parsed.data.areaId));
    revalidateDaily(parsed.data.date);
    return { ok: true, id: win.id, text: win.text };
  } catch {
    return { error: "Could not add the win." };
  }
}

export async function deleteWinAction(id: string): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing win." };
  try {
    await withActivity("win.deleted", () => deleteWin(id));
    revalidatePath("/today");
    revalidatePath("/daily/[date]", "page");
    revalidatePath("/dashboard");
    revalidatePath("/calendar");
    return { ok: true };
  } catch {
    return { error: "Could not remove the win." };
  }
}

const trackerLogSchema = z.object({
  trackerId: z.string().min(1),
  date: dateSchema,
  value: z.number().min(0).max(100000),
});

export async function logTrackerAction(input: {
  trackerId: string;
  date: string;
  value: number;
}): Promise<{ ok?: true; error?: string }> {
  const parsed = trackerLogSchema.safeParse(input);
  if (!parsed.success) return { error: "Could not save the check-in." };
  try {
    await withActivity("habit.logged", () => setTrackerLogValue(parsed.data.trackerId, parsed.data.date, parsed.data.value));
    revalidateDaily(parsed.data.date);
    return { ok: true };
  } catch {
    return { error: "Could not save the check-in." };
  }
}
