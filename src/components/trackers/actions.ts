"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { withActivity } from "@/server/admin/activity/record";
import { isoDateSchema, requiredText } from "@/lib/schemas/common";
import { getDb } from "@/server/db/context";
import {
  areas,
  trackerLogs,
  trackers,
  TRACKER_DIRECTIONS,
  TRACKER_KINDS,
  TRACKER_PERIODS,
  type Tracker,
  type TrackerLogMeta,
} from "@/server/db/schema";
import { award } from "@/server/gamification/award";
import {
  isBadmintonTracker,
  isScreenTimeTracker,
  SCREEN_TIME_TEMPLATE,
} from "@/server/services/trackers";
import { friendlyValidationMessage } from "@/lib/validation-messages";
import { markUserTrackerCreated } from "@/server/services/tracker-seed";

const optionalNonNegative = (label: string, max = 1_000_000) =>
  z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((raw, ctx) => {
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0 || num > max) {
        ctx.addIssue({ code: "custom", message: `Enter a valid ${label}.` });
        return z.NEVER;
      }
      return num;
    });

const trackerSchema = z.object({
  name: requiredText(60),
  icon: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => (value ? value : "activity")),
  areaId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : null)),
  kind: z.enum(TRACKER_KINDS),
  unit: z
    .string()
    .trim()
    .max(24)
    .optional()
    .transform((value) => value ?? ""),
  targetValue: optionalNonNegative("target value"),
  targetPeriod: z.enum(TRACKER_PERIODS),
  targetDirection: z.enum(TRACKER_DIRECTIONS).optional(),
});

function parseTrackerForm(formData: FormData) {
  const direction = String(formData.get("targetDirection") ?? "").trim();
  return trackerSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    icon: String(formData.get("icon") ?? ""),
    areaId: String(formData.get("areaId") ?? ""),
    kind: String(formData.get("kind") ?? ""),
    unit: String(formData.get("unit") ?? ""),
    targetValue: String(formData.get("targetValue") ?? ""),
    targetPeriod: String(formData.get("targetPeriod") ?? ""),
    targetDirection: direction || undefined,
  });
}

function normalizeTrackerTarget(
  data: z.infer<typeof trackerSchema>,
): Pick<Tracker, "unit" | "targetValue" | "targetPeriod" | "targetDirection"> {
  if (data.kind === "bool") {
    return {
      unit: "",
      targetValue: 1,
      targetPeriod: "day",
      targetDirection: "at_least",
    };
  }
  return {
    unit: data.unit,
    targetValue: data.targetValue,
    targetPeriod: data.targetPeriod,
    targetDirection: data.targetDirection ?? "at_least",
  };
}

function revalidateTrackerPaths(trackerId?: string) {
  revalidatePath("/hobbies");
  if (trackerId) revalidatePath(`/hobbies/${trackerId}`);
  revalidatePath("/dashboard");
  revalidatePath("/analytics");
}

function parseOptionalInt(
  raw: string,
  label: string,
  min: number,
  max: number,
): number | null | string {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < min || num > max)
    return `Enter ${label} between ${min} and ${max}.`;
  return num;
}

function parseBadmintonMeta(
  formData: FormData,
  durationValue: number,
): { meta: TrackerLogMeta | null; error?: string } {
  const played = parseOptionalInt(
    String(formData.get("matchesPlayed") ?? ""),
    "matches played",
    0,
    99,
  );
  if (typeof played === "string") return { meta: null, error: played };
  const won = parseOptionalInt(String(formData.get("matchesWon") ?? ""), "matches won", 0, 99);
  if (typeof won === "string") return { meta: null, error: won };
  const intensity = parseOptionalInt(String(formData.get("intensity") ?? ""), "intensity", 1, 5);
  if (typeof intensity === "string") return { meta: null, error: intensity };
  if (played != null && won != null && won > played) {
    return { meta: null, error: "Matches won cannot exceed matches played." };
  }
  if (played == null && won != null && won > 0) {
    return { meta: null, error: "Add matches played to record wins." };
  }

  const meta: TrackerLogMeta = {};
  if (durationValue > 0) meta.durationMin = durationValue;
  if (played != null) meta.matchesPlayed = played;
  if (won != null) meta.matchesWon = won;
  if (intensity != null) meta.intensity = intensity;
  return { meta: Object.keys(meta).length > 0 ? meta : null };
}

function parseNote(formData: FormData): string | null {
  const raw = String(formData.get("note") ?? "").trim();
  if (!raw) return null;
  return raw.slice(0, 500);
}

export async function createTrackerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const db = await getDb();
  const parsed = parseTrackerForm(formData);
  if (!parsed.success) {
    return {
      error: friendlyValidationMessage(parsed.error, { fallback: "Check the tracker details." }),
    };
  }
  const data = parsed.data;
  try {
    const duplicate = await db
      .select({ id: trackers.id })
      .from(trackers)
      .where(eq(trackers.name, data.name))
      .limit(1);
    if (duplicate.length > 0) return { error: "A tracker with that name already exists." };
    const [maxRow] = await db
      .select({ max: sql<number>`coalesce(max(${trackers.sortOrder}), 0)` })
      .from(trackers);
    await db.insert(trackers).values({
      name: data.name,
      icon: data.icon,
      areaId: data.areaId,
      kind: data.kind,
      ...normalizeTrackerTarget(data),
      sortOrder: Number(maxRow?.max ?? 0) + 1,
    });
    await markUserTrackerCreated(db);
  } catch {
    return { error: "Could not save the tracker. Try again." };
  }
  revalidateTrackerPaths();
  return { success: `Added ${data.name}.` };
}

export async function createScreenTimeTemplateAction(): Promise<void> {
  const db = await getDb();
  const [health] = await db
    .select({ id: areas.id })
    .from(areas)
    .where(eq(areas.name, "Health"))
    .limit(1);
  const existing = await db.select({ name: trackers.name }).from(trackers);
  const existingNames = new Set(existing.map((row) => row.name));
  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${trackers.sortOrder}), 0)` })
    .from(trackers);
  let order = Number(maxRow?.max ?? 0);
  let added = false;
  for (const preset of SCREEN_TIME_TEMPLATE) {
    if (existingNames.has(preset.name)) continue;
    order += 1;
    await db
      .insert(trackers)
      .values({
        name: preset.name,
        icon: preset.icon,
        areaId: health?.id ?? null,
        kind: preset.kind,
        unit: preset.unit,
        targetValue: preset.targetValue,
        targetPeriod: preset.targetPeriod,
        targetDirection: preset.targetDirection,
        sortOrder: order,
      })
      .onConflictDoNothing();
    added = true;
  }
  if (added) await markUserTrackerCreated(db);
  revalidateTrackerPaths();
}

export async function logScreenTimeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const db = await getDb();
  const dateParsed = isoDateSchema.safeParse(String(formData.get("date") ?? ""));
  if (!dateParsed.success) return { error: "Pick a valid date." };
  const date = dateParsed.data;
  const rows = await db.select().from(trackers);
  const screenTimeTrackers = rows.filter(
    (tracker) => tracker.active && isScreenTimeTracker(tracker),
  );
  if (screenTimeTrackers.length === 0) {
    return { error: "Add screen-time trackers from Hobbies first." };
  }

  const entries: { trackerId: string; value: number }[] = [];
  for (const tracker of screenTimeTrackers) {
    const raw = String(formData.get(`value_${tracker.id}`) ?? "").trim();
    if (!raw) continue;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
      return { error: `Enter a valid value for ${tracker.name}.` };
    }
    entries.push({ trackerId: tracker.id, value });
  }
  if (entries.length === 0) return { error: "Enter at least one value." };

  try {
    for (const entry of entries) {
      await db
        .delete(trackerLogs)
        .where(and(eq(trackerLogs.trackerId, entry.trackerId), eq(trackerLogs.date, date)));
      const inserted = await db
        .insert(trackerLogs)
        .values({ trackerId: entry.trackerId, date, value: entry.value, note: null })
        .returning({ id: trackerLogs.id });
      const logId = inserted[0]?.id;
      if (logId) {
        await award({ module: "hobbies", sourceId: logId, reason: "tracker.log" });
      }
    }
  } catch {
    return { error: "Could not save the screen time. Try again." };
  }
  revalidateTrackerPaths();
  return { success: "Screen time saved." };
}

export async function createBadmintonPresetAction(): Promise<void> {
  const db = await getDb();
  const existing = await db
    .select({ id: trackers.id })
    .from(trackers)
    .where(eq(trackers.name, "Badminton"))
    .limit(1);
  if (existing.length > 0) return;
  const [hobbies] = await db
    .select({ id: areas.id })
    .from(areas)
    .where(eq(areas.name, "Hobbies"))
    .limit(1);
  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${trackers.sortOrder}), 0)` })
    .from(trackers);
  await db
    .insert(trackers)
    .values({
      name: "Badminton",
      icon: "activity",
      areaId: hobbies?.id ?? null,
      kind: "duration",
      unit: "min",
      targetValue: 60,
      targetPeriod: "week",
      sortOrder: Number(maxRow?.max ?? 0) + 1,
    })
    .onConflictDoNothing();
  await markUserTrackerCreated(db);
  revalidateTrackerPaths();
}

export async function updateTrackerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { error: "Missing tracker." };
  const parsed = parseTrackerForm(formData);
  if (!parsed.success) {
    return {
      error: friendlyValidationMessage(parsed.error, { fallback: "Check the tracker details." }),
    };
  }
  const data = parsed.data;
  try {
    const duplicate = await db
      .select({ id: trackers.id })
      .from(trackers)
      .where(and(eq(trackers.name, data.name), ne(trackers.id, id)))
      .limit(1);
    if (duplicate.length > 0) return { error: "Another tracker already uses that name." };
    const result = await db
      .update(trackers)
      .set({
        name: data.name,
        icon: data.icon,
        areaId: data.areaId,
        kind: data.kind,
        ...normalizeTrackerTarget(data),
        updatedAt: new Date(),
      })
      .where(eq(trackers.id, id))
      .returning({ id: trackers.id });
    if (result.length === 0) return { error: "That tracker no longer exists." };
  } catch {
    return { error: "Could not save the tracker. Try again." };
  }
  revalidateTrackerPaths(id);
  return { success: "Saved." };
}

export async function toggleTrackerActiveAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const [tracker] = await db
    .select({ active: trackers.active })
    .from(trackers)
    .where(eq(trackers.id, id))
    .limit(1);
  if (!tracker) return;
  await db
    .update(trackers)
    .set({ active: !tracker.active, updatedAt: new Date() })
    .where(eq(trackers.id, id));
  revalidateTrackerPaths(id);
}

export async function deleteTrackerAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await db.delete(trackers).where(eq(trackers.id, id));
  revalidateTrackerPaths(id);
  redirect("/hobbies");
}

export async function toggleBoolTrackerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const db = await getDb();
  const trackerId = String(formData.get("trackerId") ?? "").trim();
  const dateParsed = isoDateSchema.safeParse(String(formData.get("date") ?? ""));
  if (!trackerId) return { error: "Missing tracker." };
  if (!dateParsed.success) return { error: "Pick a valid date." };
  const date = dateParsed.data;
  const [tracker] = await db
    .select({ id: trackers.id, kind: trackers.kind })
    .from(trackers)
    .where(eq(trackers.id, trackerId))
    .limit(1);
  if (!tracker) return { error: "That tracker no longer exists." };
  if (tracker.kind !== "bool") return { error: "Only done trackers can be toggled." };

  const existing = await db
    .select({ id: trackerLogs.id })
    .from(trackerLogs)
    .where(and(eq(trackerLogs.trackerId, trackerId), eq(trackerLogs.date, date)))
    .limit(1);

  try {
    await withActivity("habit.checked", async () => {
      if (existing.length > 0) {
        await db
          .delete(trackerLogs)
          .where(and(eq(trackerLogs.trackerId, trackerId), eq(trackerLogs.date, date)));
      } else {
        const inserted = await db
          .insert(trackerLogs)
          .values({ trackerId, date, value: 1, note: null })
          .returning({ id: trackerLogs.id });
        const logId = inserted[0]?.id;
        if (logId) {
          await award({ module: "hobbies", sourceId: logId, reason: "tracker.log" });
        }
      }
    });
  } catch {
    return { error: "Could not update the check-in. Try again." };
  }
  revalidateTrackerPaths(trackerId);
  return { success: existing.length > 0 ? "Check-in removed." : "Check-in saved." };
}

export async function quickLogTrackerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const db = await getDb();
  const trackerId = String(formData.get("trackerId") ?? "").trim();
  const dateParsed = isoDateSchema.safeParse(String(formData.get("date") ?? ""));
  if (!trackerId) return { error: "Missing tracker." };
  if (!dateParsed.success) return { error: "Pick a valid date." };
  const rawValue = String(formData.get("value") ?? "").trim();
  const value = Number(rawValue);
  if (!rawValue || !Number.isFinite(value) || value <= 0 || value > 1_000_000) {
    return { error: "Enter a value greater than zero." };
  }
  const [tracker] = await db
    .select({ id: trackers.id, kind: trackers.kind })
    .from(trackers)
    .where(eq(trackers.id, trackerId))
    .limit(1);
  if (!tracker) return { error: "That tracker no longer exists." };
  if (tracker.kind === "bool") return { error: "Use the check-in button for done trackers." };

  try {
    await withActivity("habit.logged", async () => {
      const inserted = await db
        .insert(trackerLogs)
        .values({ trackerId, date: dateParsed.data, value, note: null })
        .returning({ id: trackerLogs.id });
      const logId = inserted[0]?.id;
      if (logId) {
        await award({ module: "hobbies", sourceId: logId, reason: "tracker.log" });
      }
    });
  } catch {
    return { error: "Could not save the log. Try again." };
  }
  revalidateTrackerPaths(trackerId);
  return { success: "Logged." };
}

async function loadTrackerAndLogValue(
  formData: FormData,
  tracker: Tracker,
): Promise<{ value: number; error?: string }> {
  if (tracker.kind === "bool") return { value: 1 };
  const raw = String(formData.get("value") ?? "").trim();
  const value = Number(raw);
  if (!raw || !Number.isFinite(value) || value <= 0 || value > 1_000_000) {
    return { value: 0, error: "Enter a value greater than zero." };
  }
  return { value };
}

export async function logTrackerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const trackerId = String(formData.get("trackerId") ?? "").trim();
  const dateParsed = isoDateSchema.safeParse(String(formData.get("date") ?? ""));
  if (!trackerId) return { error: "Missing tracker." };
  if (!dateParsed.success) return { error: "Pick a valid date." };

  const [tracker] = await db.select().from(trackers).where(eq(trackers.id, trackerId)).limit(1);
  if (!tracker) return { error: "That tracker no longer exists." };

  const { value, error: valueError } = await loadTrackerAndLogValue(formData, tracker);
  if (valueError) return { error: valueError };

  const badminton = isBadmintonTracker(tracker);
  let meta: TrackerLogMeta | null = null;
  if (badminton) {
    const parsedMeta = parseBadmintonMeta(formData, value);
    if (parsedMeta.error) return { error: parsedMeta.error };
    meta = parsedMeta.meta;
  }

  try {
    await withActivity("habit.logged", async () => {
      if (tracker.kind === "bool") {
        await db
          .delete(trackerLogs)
          .where(and(eq(trackerLogs.trackerId, trackerId), eq(trackerLogs.date, dateParsed.data)));
      }
      const inserted = await db
        .insert(trackerLogs)
        .values({
          trackerId,
          date: dateParsed.data,
          value,
          note: parseNote(formData),
          meta,
        })
        .returning({ id: trackerLogs.id });
      const logId = inserted[0]?.id;
      if (logId) {
        await award({ module: "hobbies", sourceId: logId, reason: "tracker.log" });
      }
    });
  } catch {
    return { error: "Could not save the log. Try again." };
  }
  revalidateTrackerPaths(trackerId);
  return { success: "Log saved." };
}

export async function updateTrackerLogAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  const dateParsed = isoDateSchema.safeParse(String(formData.get("date") ?? ""));
  if (!id) return { error: "Missing log entry." };
  if (!dateParsed.success) return { error: "Pick a valid date." };

  const [log] = await db.select().from(trackerLogs).where(eq(trackerLogs.id, id)).limit(1);
  if (!log) return { error: "That log no longer exists." };

  const [tracker] = await db.select().from(trackers).where(eq(trackers.id, log.trackerId)).limit(1);
  if (!tracker) return { error: "That tracker no longer exists." };

  const { value, error: valueError } = await loadTrackerAndLogValue(formData, tracker);
  if (valueError) return { error: valueError };

  let meta: TrackerLogMeta | null = (log.meta ?? null) as TrackerLogMeta | null;
  if (isBadmintonTracker(tracker)) {
    const parsedMeta = parseBadmintonMeta(formData, value);
    if (parsedMeta.error) return { error: parsedMeta.error };
    meta = parsedMeta.meta;
  }

  try {
    await db
      .update(trackerLogs)
      .set({
        date: dateParsed.data,
        value,
        note: parseNote(formData),
        meta,
      })
      .where(eq(trackerLogs.id, id));
  } catch {
    return { error: "Could not save the log. Try again." };
  }
  revalidateTrackerPaths(log.trackerId);
  return { success: "Log updated." };
}

export async function deleteTrackerLogAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const [log] = await db
    .select({ trackerId: trackerLogs.trackerId })
    .from(trackerLogs)
    .where(eq(trackerLogs.id, id))
    .limit(1);
  if (!log) return;
  await db.delete(trackerLogs).where(eq(trackerLogs.id, id));
  revalidateTrackerPaths(log.trackerId);
}
