"use server";

import { revalidatePath } from "next/cache";
import { asc } from "drizzle-orm";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { getDb } from "@/server/db/context";
import { areas } from "@/server/db/schema";
import { saveAreaVision, saveYearVision } from "@/server/services/goals";
import { friendlyValidationMessage } from "@/lib/validation-messages";

const visionFormSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  theme: z.string().trim().max(160, "Keep the theme under 160 characters."),
  statement: z.string().trim().max(4000),
});

export async function saveVisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const parsed = visionFormSchema.safeParse({
    year: formData.get("year") ?? 2027,
    theme: String(formData.get("theme") ?? ""),
    statement: String(formData.get("statement") ?? ""),
  });
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the vision text." }) };
  }

  try {
    const areaRows = await db.select().from(areas).orderBy(asc(areas.sortOrder), asc(areas.name));
    await saveYearVision(parsed.data.year, parsed.data.theme, parsed.data.statement);
    for (const area of areaRows) {
      const statement = String(formData.get(`area_${area.id}`) ?? "").trim();
      await saveAreaVision(parsed.data.year, area.id, statement);
    }
  } catch {
    return { error: "Could not save the vision. Try again." };
  }

  revalidatePath("/vision");
  revalidatePath("/dashboard");
  revalidatePath("/goals");
  return { success: "Vision saved." };
}


const areaVisionSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  areaId: z.string().min(1),
  statement: z.string().trim().max(2000, "Keep the vision under 2000 characters."),
});

export async function saveAreaVisionAction(input: {
  year: number;
  areaId: string;
  statement: string;
}): Promise<{ error?: string; success?: boolean }> {
  const parsed = areaVisionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the vision text." }) };
  }

  try {
    await saveAreaVision(parsed.data.year, parsed.data.areaId, parsed.data.statement);
  } catch {
    return { error: "Could not save the vision. Try again." };
  }

  revalidatePath("/vision");
  revalidatePath("/dashboard");
  revalidatePath("/goals");
  return { success: true };
}
