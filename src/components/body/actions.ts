"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import type { FormState } from "@/lib/form-state";
import { withActivity } from "@/server/admin/activity/record";
import { isoDateSchema } from "@/lib/schemas/common";
import { getDb } from "@/server/db/context";
import { bodyMetrics } from "@/server/db/schema";
import { award } from "@/server/gamification/award";
import {
  BODY_METRIC_FIELDS,
  BODY_METRIC_KEYS,
  BODY_TARGET_SETTING_KEYS,
  saveBodyMetric,
  type BodyMetricInput,
  type BodyMetricKey,
} from "@/server/services/body";
import { setSetting } from "@/server/settings";

function revalidateBodyPaths() {
  revalidatePath("/body");
  revalidatePath("/dashboard");
  revalidatePath("/analytics");
}

function parseMetricValue(
  raw: string,
  metric: BodyMetricKey,
): { value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };
  const config = BODY_METRIC_FIELDS[metric];
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < config.min || num > config.max) {
    return {
      value: null,
      error: `${config.label} must be between ${config.min} and ${config.max}.`,
    };
  }
  if (config.integer && !Number.isInteger(num)) {
    return { value: null, error: `${config.label} must be a whole number.` };
  }
  return { value: num };
}

export async function saveBodyMetricAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const dateParsed = isoDateSchema.safeParse(String(formData.get("date") ?? ""));
  if (!dateParsed.success) return { error: "Pick a valid date." };

  const input: BodyMetricInput = { date: dateParsed.data };
  let hasValue = false;
  for (const metric of BODY_METRIC_KEYS) {
    const parsed = parseMetricValue(String(formData.get(metric) ?? ""), metric);
    if (parsed.error) return { error: parsed.error };
    input[metric] = parsed.value;
    if (parsed.value != null) hasValue = true;
  }
  if (!hasValue) {
    return { error: "Add at least one metric before saving." };
  }
  const noteRaw = String(formData.get("note") ?? "").trim();
  if (noteRaw) input.note = noteRaw.slice(0, 500);

  try {
    const saved = await withActivity("body.logged", () => saveBodyMetric(input));
    await award({ module: "body", sourceId: saved.id, reason: "body.log" });
  } catch {
    return { error: "Could not save the entry. Try again." };
  }
  revalidateBodyPaths();
  return { success: "Saved." };
}

export async function saveBodyTargetsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const updates: { key: string; value: string }[] = [];
  for (const metric of BODY_METRIC_KEYS) {
    const raw = String(formData.get(`target_${metric}`) ?? "").trim();
    if (!raw) {
      updates.push({ key: BODY_TARGET_SETTING_KEYS[metric], value: "" });
      continue;
    }
    const num = Number(raw);
    const config = BODY_METRIC_FIELDS[metric];
    if (!Number.isFinite(num) || num <= 0 || num > config.max) {
      return { error: `Enter a valid ${config.label.toLowerCase()} target.` };
    }
    updates.push({ key: BODY_TARGET_SETTING_KEYS[metric], value: String(num) });
  }
  try {
    for (const update of updates) {
      await setSetting(update.key, update.value);
    }
  } catch {
    return { error: "Could not save targets. Try again." };
  }
  revalidateBodyPaths();
  return { success: "Targets saved." };
}

export async function deleteBodyMetricAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await db.delete(bodyMetrics).where(eq(bodyMetrics.id, id));
  revalidateBodyPaths();
}
