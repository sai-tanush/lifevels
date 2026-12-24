"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { withActivity } from "@/server/admin/activity/record";
import { isValidISODate, todayISO } from "@/lib/dates";
import { areaColorSchema, isoDateSchema, requiredText } from "@/lib/schemas/common";
import { getDb } from "@/server/db/context";
import {
  LEARNING_ITEM_TYPES,
  LEARNING_STATUSES,
  learningFields,
  learningItems,
  learningNotes,
  learningSessions,
} from "@/server/db/schema";
import { award } from "@/server/gamification/award";
import { friendlyValidationMessage } from "@/lib/validation-messages";

function revalidateLearning(fieldId?: string) {
  revalidatePath("/learning");
  if (fieldId) revalidatePath(`/learning/${fieldId}`);
  revalidatePath("/dashboard");
  revalidatePath("/analytics");
}

const fieldSchema = z.object({
  name: requiredText(60),
  icon: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => (value ? value : "book-open")),
  color: areaColorSchema.default("blue"),
});

function parseFieldForm(formData: FormData) {
  return fieldSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    icon: String(formData.get("icon") ?? ""),
    color: String(formData.get("color") ?? "blue"),
  });
}

export async function createFieldAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const parsed = parseFieldForm(formData);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the field details." }) };
  }
  const data = parsed.data;
  try {
    const duplicate = await db
      .select({ id: learningFields.id })
      .from(learningFields)
      .where(eq(learningFields.name, data.name))
      .limit(1);
    if (duplicate.length > 0) return { error: "A field with that name already exists." };
    const [maxRow] = await db
      .select({ max: sql<number>`coalesce(max(${learningFields.sortOrder}), 0)` })
      .from(learningFields);
    await db.insert(learningFields).values({
      name: data.name,
      icon: data.icon,
      color: data.color,
      sortOrder: Number(maxRow?.max ?? 0) + 1,
    });
  } catch {
    return { error: "Could not add the field. Try again." };
  }
  revalidateLearning();
  return { success: `Added ${data.name}.` };
}

export async function updateFieldAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { error: "Missing field." };
  const parsed = parseFieldForm(formData);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the field details." }) };
  }
  const data = parsed.data;
  try {
    const duplicate = await db
      .select({ id: learningFields.id })
      .from(learningFields)
      .where(and(eq(learningFields.name, data.name), ne(learningFields.id, id)))
      .limit(1);
    if (duplicate.length > 0) return { error: "Another field already uses that name." };
    const result = await db
      .update(learningFields)
      .set({
        name: data.name,
        icon: data.icon,
        color: data.color,
        updatedAt: new Date(),
      })
      .where(eq(learningFields.id, id))
      .returning({ id: learningFields.id });
    if (result.length === 0) return { error: "That field no longer exists." };
  } catch {
    return { error: "Could not save the field. Try again." };
  }
  revalidateLearning(id);
  return { success: "Saved." };
}

export async function deleteFieldAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await db.delete(learningFields).where(eq(learningFields.id, id));
  revalidateLearning();
  redirect("/learning");
}

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((raw, ctx) => {
    if (!raw) return null;
    if (!/^https?:\/\//i.test(raw)) {
      ctx.addIssue({ code: "custom", message: "URL must start with http:// or https://" });
      return z.NEVER;
    }
    return raw;
  });

const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((raw, ctx) => {
    if (!raw) return null;
    if (!isValidISODate(raw)) {
      ctx.addIssue({ code: "custom", message: "Pick a valid date." });
      return z.NEVER;
    }
    return raw;
  });

const optionalNotes = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .transform((value) => (value ? value : null));

const optionalProgress = z
  .string()
  .trim()
  .optional()
  .transform((raw, ctx) => {
    if (!raw) return null;
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 0 || num > 100) {
      ctx.addIssue({ code: "custom", message: "Progress must be a whole number from 0 to 100." });
      return z.NEVER;
    }
    return num;
  });

const itemSchema = z.object({
  type: z.enum(LEARNING_ITEM_TYPES),
  title: requiredText(120),
  status: z.enum(LEARNING_STATUSES).default("planned"),
  progressPct: optionalProgress,
  url: optionalUrl,
  notes: optionalNotes,
  startedAt: optionalDate,
  finishedAt: optionalDate,
});

function parseItemForm(formData: FormData) {
  return itemSchema.safeParse({
    type: String(formData.get("type") ?? ""),
    title: String(formData.get("title") ?? ""),
    status: String(formData.get("status") ?? "planned") || "planned",
    progressPct: String(formData.get("progressPct") ?? ""),
    url: String(formData.get("url") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    startedAt: String(formData.get("startedAt") ?? ""),
    finishedAt: String(formData.get("finishedAt") ?? ""),
  });
}

export async function createItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const fieldId = String(formData.get("fieldId") ?? "").trim();
  if (!fieldId) return { error: "Missing field." };
  const parsed = parseItemForm(formData);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the item details." }) };
  }
  const data = parsed.data;
  try {
    const [field] = await db
      .select({ id: learningFields.id })
      .from(learningFields)
      .where(eq(learningFields.id, fieldId))
      .limit(1);
    if (!field) return { error: "That field no longer exists." };
    const today = todayISO();
    const progressPct = data.status === "completed" ? 100 : (data.progressPct ?? 0);
    const startedAt =
      data.startedAt ??
      (data.status === "in_progress" || data.status === "completed" ? today : null);
    const finishedAt =
      data.status === "completed" ? (data.finishedAt ?? today) : (data.finishedAt ?? null);
    const inserted = await db
      .insert(learningItems)
      .values({
        fieldId,
        type: data.type,
        title: data.title,
        status: data.status,
        progressPct,
        url: data.url,
        notes: data.notes,
        startedAt,
        finishedAt,
      })
      .returning({ id: learningItems.id });
    if (data.status === "completed" && inserted[0]?.id) {
      await award({
        module: "learning",
        sourceId: inserted[0].id,
        reason: "learning.item.completed",
      });
    }
  } catch {
    return { error: "Could not add the item. Try again." };
  }
  revalidateLearning(fieldId);
  return { success: `Added ${data.title}.` };
}

export async function updateItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { error: "Missing item." };
  const parsed = parseItemForm(formData);
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the item details." }) };
  }
  const data = parsed.data;
  const [existing] = await db.select().from(learningItems).where(eq(learningItems.id, id)).limit(1);
  if (!existing) return { error: "That item no longer exists." };

  const today = todayISO();
  const progressPct =
    data.status === "completed" ? 100 : (data.progressPct ?? existing.progressPct);
  const startedAt =
    data.startedAt ??
    existing.startedAt ??
    (data.status === "in_progress" || data.status === "completed" ? today : null);
  const finishedAt =
    data.status === "completed"
      ? (data.finishedAt ?? existing.finishedAt ?? today)
      : data.status === "dropped"
        ? (data.finishedAt ?? null)
        : null;

  try {
    await db
      .update(learningItems)
      .set({
        type: data.type,
        title: data.title,
        status: data.status,
        progressPct,
        url: data.url,
        notes: data.notes,
        startedAt,
        finishedAt,
        updatedAt: new Date(),
      })
      .where(eq(learningItems.id, id));
    if (data.status === "completed") {
      await award({
        module: "learning",
        sourceId: id,
        reason: "learning.item.completed",
      });
    }
  } catch {
    return { error: "Could not save the item. Try again." };
  }
  revalidateLearning(existing.fieldId);
  return { success: data.status === "completed" ? "Marked done." : "Saved." };
}

export async function deleteItemAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const [item] = await db
    .select({ fieldId: learningItems.fieldId })
    .from(learningItems)
    .where(eq(learningItems.id, id))
    .limit(1);
  if (!item) return;
  await db.delete(learningItems).where(eq(learningItems.id, id));
  revalidateLearning(item.fieldId);
}

export async function logSessionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const fieldId = String(formData.get("fieldId") ?? "").trim();
  if (!fieldId) return { error: "Missing field." };
  const dateParsed = isoDateSchema.safeParse(String(formData.get("date") ?? todayISO()));
  if (!dateParsed.success) return { error: "Pick a valid date." };

  const rawMinutes = String(formData.get("minutes") ?? "").trim();
  const minutes = Number(rawMinutes);
  if (!rawMinutes || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    return { error: "Minutes must be a whole number from 1 to 1440." };
  }

  const itemIdRaw = String(formData.get("itemId") ?? "").trim();
  const itemId = itemIdRaw || null;

  try {
    const [field] = await db
      .select({ id: learningFields.id })
      .from(learningFields)
      .where(eq(learningFields.id, fieldId))
      .limit(1);
    if (!field) return { error: "That field no longer exists." };
    if (itemId) {
      const [item] = await db
        .select({ id: learningItems.id, fieldId: learningItems.fieldId })
        .from(learningItems)
        .where(eq(learningItems.id, itemId))
        .limit(1);
      if (!item) return { error: "That item no longer exists." };
      if (item.fieldId !== fieldId) return { error: "That item belongs to another field." };
    }
    const noteRaw = String(formData.get("notes") ?? "").trim();
    const inserted = await withActivity("learning.logged", () =>
      db
        .insert(learningSessions)
        .values({
          fieldId,
          itemId,
          date: dateParsed.data,
          minutes,
          notes: noteRaw ? noteRaw.slice(0, 500) : null,
        })
        .returning({ id: learningSessions.id }),
    );
    if (inserted[0]?.id) {
      await award({
        module: "learning",
        sourceId: inserted[0].id,
        reason: "learning.session",
      });
    }
  } catch {
    return { error: "Could not save the session. Try again." };
  }
  revalidateLearning(fieldId);
  return { success: `Logged ${minutes} min.` };
}

export async function createNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const db = await getDb();
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return { error: "Write down one thing you learned." };
  if (text.length > 600) return { error: "Keep notes under 600 characters." };
  const fieldIdRaw = String(formData.get("fieldId") ?? "").trim();
  const fieldId = fieldIdRaw || null;
  const dateRaw = String(formData.get("date") ?? "").trim() || todayISO();
  if (!isValidISODate(dateRaw)) return { error: "Pick a valid date." };
  try {
    if (fieldId) {
      const [field] = await db
        .select({ id: learningFields.id })
        .from(learningFields)
        .where(eq(learningFields.id, fieldId))
        .limit(1);
      if (!field) return { error: "That field no longer exists." };
    }
    await db.insert(learningNotes).values({ date: dateRaw, fieldId, text });
  } catch {
    return { error: "Could not save the note. Try again." };
  }
  revalidatePath("/learning");
  return { success: "Noted." };
}

export async function deleteNoteAction(formData: FormData): Promise<void> {
  const db = await getDb();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await db.delete(learningNotes).where(eq(learningNotes.id, id));
  revalidatePath("/learning");
}
