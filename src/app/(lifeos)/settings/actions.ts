"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { areas } from "@/server/db/schema";
import { areaSchema } from "@/lib/schemas/common";
import type { FormState } from "@/lib/form-state";
import { withActivity } from "@/server/admin/activity/record";
import { TIMEZONE_VALUES } from "@/lib/timezones";
import { SETTING_KEYS, setSetting } from "@/server/settings";
import { ONBOARDING_KEYS } from "@/lib/onboarding";
import { friendlyValidationMessage } from "@/lib/validation-messages";

function revalidateApp() {
  revalidatePath("/settings");
  revalidatePath("/dashboard");
  revalidatePath("/", "layout");
}

export async function updatePreferencesAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const timezone = String(formData.get("timezone") ?? "");
  if (!TIMEZONE_VALUES.includes(timezone)) {
    return { error: "Choose a supported timezone." };
  }
  try {
    await withActivity("settings.updated", async () => {
      await setSetting(SETTING_KEYS.timezone, timezone);
      // Week start is Monday and currency is INR for now (DESIGN.md / PLAN.md).
      await setSetting(SETTING_KEYS.weekStart, "1");
      await setSetting(SETTING_KEYS.currency, "INR");
      await setSetting(
        ONBOARDING_KEYS.hunterEnabled,
        formData.get("hunterEnabled") ? "true" : "false",
      );
    });
  } catch {
    return { error: "Could not save preferences. Try again." };
  }
  revalidateApp();
  return { success: "Preferences saved." };
}

function parseAreaForm(formData: FormData) {
  return areaSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    icon: String(formData.get("icon") ?? ""),
    color: String(formData.get("color") ?? "gray"),
    description: String(formData.get("description") ?? ""),
  });
}

export async function createAreaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const parsed = parseAreaForm(formData);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the area details." }) };
  }
  try {
    const duplicate = await db
      .select({ id: areas.id })
      .from(areas)
      .where(eq(areas.name, parsed.data.name))
      .limit(1);
    if (duplicate.length > 0) {
      return { error: "An area with that name already exists." };
    }
    const [maxRow] = await db
      .select({ max: sql<number>`coalesce(max(${areas.sortOrder}), 0)` })
      .from(areas);
    await db.insert(areas).values({
      name: parsed.data.name,
      icon: parsed.data.icon,
      color: parsed.data.color,
      description: parsed.data.description ?? null,
      sortOrder: Number(maxRow?.max ?? 0) + 1,
    });
  } catch {
    return { error: "Could not add the area. Try again." };
  }
  revalidateApp();
  return { success: `Added ${parsed.data.name}.` };
}

export async function updateAreaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { error: "Missing area." };
  const parsed = parseAreaForm(formData);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the area details." }) };
  }
  try {
    const duplicate = await db
      .select({ id: areas.id })
      .from(areas)
      .where(and(eq(areas.name, parsed.data.name), ne(areas.id, id)))
      .limit(1);
    if (duplicate.length > 0) {
      return { error: "Another area already uses that name." };
    }
    const result = await db
      .update(areas)
      .set({
        name: parsed.data.name,
        icon: parsed.data.icon,
        color: parsed.data.color,
        description: parsed.data.description ?? null,
        updatedAt: new Date(),
      })
      .where(eq(areas.id, id))
      .returning({ id: areas.id });
    if (result.length === 0) return { error: "That area no longer exists." };
  } catch {
    return { error: "Could not save the area. Try again." };
  }
  revalidateApp();
  return { success: "Saved." };
}

export async function deleteAreaAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await db.delete(areas).where(eq(areas.id, id));
  revalidateApp();
}
