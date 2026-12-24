"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/context";
import { withActivity } from "@/server/admin/activity/record";
import {
  bodyMetrics,
  finAccounts,
  finCategories,
  finPockets,
  tasks,
  transactions,
  wins,
} from "@/server/db/schema";
import { isValidISODate, todayISO } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { award } from "@/server/gamification/award";
import type { QuickActionResult, QuickAddOptions } from "./types";
import { friendlyValidationMessage } from "@/lib/validation-messages";

function resolveDate(value: string | undefined, label = "date"): { date?: string; error?: string } {
  const raw = value?.trim();
  if (!raw) return { date: todayISO() };
  if (!isValidISODate(raw)) return { error: `Enter a valid ${label} (YYYY-MM-DD).` };
  return { date: raw };
}

function fail(error: string): QuickActionResult {
  return { ok: false, error };
}

export async function getQuickAddOptionsAction(): Promise<QuickAddOptions> {
  const db = await getDb();
  const rows = await db
    .select({ id: finCategories.id, name: finCategories.name })
    .from(finCategories)
    .where(and(eq(finCategories.type, "expense"), eq(finCategories.active, true)))
    .orderBy(asc(finCategories.sortOrder), asc(finCategories.name));
  return { expenseCategories: rows };
}

const taskInputSchema = z.object({
  title: z.string().trim().min(1, "Add a task title.").max(200, "Keep it under 200 characters."),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional().default("medium"),
  dueDate: z.string().trim().optional(),
});

export async function createQuickTaskAction(input: {
  title: string;
  priority?: string;
  dueDate?: string;
}): Promise<QuickActionResult> {
  const db = await getDb();
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail(friendlyValidationMessage(parsed.error, { fallback: "Check the task details." }));
  }
  const dateResult = resolveDate(parsed.data.dueDate, "due date");
  if (dateResult.error || !dateResult.date) return fail(dateResult.error ?? "Invalid date.");
  try {
    const row = await withActivity("task.created", () =>
      db
        .insert(tasks)
        .values({
          title: parsed.data.title,
          priority: parsed.data.priority,
          dueDate: dateResult.date!,
          status: "todo",
        })
        .returning({ id: tasks.id })
        .get(),
    );
    revalidatePath("/tasks");
    revalidatePath("/today");
    revalidatePath("/dashboard");
    return { ok: true, id: row?.id };
  } catch {
    return fail("Could not save the task. Try again.");
  }
}

const winInputSchema = z.object({
  text: z.string().trim().min(1, "Write the win first.").max(500, "Keep it under 500 characters."),
  date: z.string().trim().optional(),
});

export async function createQuickWinAction(input: {
  text: string;
  date?: string;
}): Promise<QuickActionResult> {
  const db = await getDb();
  const parsed = winInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail(friendlyValidationMessage(parsed.error, { fallback: "Check the win details." }));
  }
  const dateResult = resolveDate(parsed.data.date, "date");
  if (dateResult.error || !dateResult.date) return fail(dateResult.error ?? "Invalid date.");
  try {
    const row = await withActivity("win.added", () =>
      db
        .insert(wins)
        .values({ text: parsed.data.text, date: dateResult.date! })
        .returning({ id: wins.id })
        .get(),
    );
    if (row?.id) {
      await award({ module: "daily", sourceId: row.id, reason: "win.logged" });
    }
    revalidatePath("/today");
    revalidatePath("/dashboard");
    return { ok: true, id: row?.id };
  } catch {
    return fail("Could not save the win. Try again.");
  }
}

const expenseInputSchema = z.object({
  amount: z.string().trim().min(1, "Enter an amount.").max(20, "Amount is too large."),
  categoryId: z.string().trim().optional(),
  date: z.string().trim().optional(),
  note: z.string().trim().max(200, "Keep the note under 200 characters.").optional(),
  accountId: z.string().trim().max(80).optional(),
  pocketId: z.string().trim().max(80).optional(),
});

export async function createQuickExpenseAction(input: {
  amount: string;
  categoryId?: string;
  date?: string;
  note?: string;
  accountId?: string;
  pocketId?: string;
}): Promise<QuickActionResult> {
  const db = await getDb();
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail(friendlyValidationMessage(parsed.error, { fallback: "Check the expense details." }));
  }
  const parsedAmount = parseAmount(parsed.data.amount);
  if (!parsedAmount.ok) return fail(parsedAmount.message);
  const amountPaise = parsedAmount.paise;
  const dateResult = resolveDate(parsed.data.date, "date");
  if (dateResult.error || !dateResult.date) return fail(dateResult.error ?? "Invalid date.");

  let categoryId: string | null = null;
  if (parsed.data.categoryId) {
    const [category] = await db
      .select({ id: finCategories.id })
      .from(finCategories)
      .where(
        and(eq(finCategories.id, parsed.data.categoryId), eq(finCategories.type, "expense")),
      )
      .limit(1);
    if (!category) return fail("Choose a valid expense category.");
    categoryId = category.id;
  }

  let accountId: string | null = null;
  let pocketId: string | null = null;
  let accountName: string | null = null;
  if (parsed.data.accountId) {
    const [account] = await db
      .select({ id: finAccounts.id, name: finAccounts.name })
      .from(finAccounts)
      .where(eq(finAccounts.id, parsed.data.accountId))
      .limit(1);
    if (account) {
      accountId = account.id;
      accountName = account.name;
      if (parsed.data.pocketId) {
        const [pocket] = await db
          .select({ id: finPockets.id })
          .from(finPockets)
          .where(
            and(
              eq(finPockets.id, parsed.data.pocketId),
              eq(finPockets.accountId, account.id),
            ),
          )
          .limit(1);
        if (pocket) pocketId = pocket.id;
      }
    }
  }

  try {
    const row = await withActivity("expense.logged", () =>
      db
        .insert(transactions)
        .values({
          date: dateResult.date!,
          amountPaise,
          type: "expense",
          categoryId,
          account: accountName,
          accountId,
          pocketId,
          note: parsed.data.note || null,
        })
        .returning({ id: transactions.id })
        .get(),
    );
    if (row?.id) {
      await award({ module: "finance", sourceId: row.id, reason: "transaction.log" });
    }
    revalidatePath("/finance");
    revalidatePath("/finance/accounts");
    revalidatePath("/dashboard");
    revalidatePath("/today");
    return { ok: true, id: row?.id };
  } catch {
    return fail("Could not save the expense. Try again.");
  }
}

const weightInputSchema = z.object({
  weight: z.string().trim().min(1, "Enter your weight.").max(12, "Enter a weight in kg."),
  date: z.string().trim().optional(),
});

export async function createQuickWeightAction(input: {
  weight: string;
  date?: string;
}): Promise<QuickActionResult> {
  const db = await getDb();
  const parsed = weightInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail(friendlyValidationMessage(parsed.error, { fallback: "Check the weight." }));
  }
  const weight = Number(parsed.data.weight.replace(",", "."));
  if (!Number.isFinite(weight) || weight <= 0 || weight > 500) {
    return fail("Enter a weight between 1 and 500 kg.");
  }
  const dateResult = resolveDate(parsed.data.date, "date");
  if (dateResult.error || !dateResult.date) return fail(dateResult.error ?? "Invalid date.");

  try {
    const now = new Date();
    const row = await withActivity("body.logged", () =>
      db
        .insert(bodyMetrics)
        .values({ date: dateResult.date!, weight })
        .onConflictDoUpdate({
          target: bodyMetrics.date,
          set: { weight, updatedAt: now },
        })
        .returning({ id: bodyMetrics.id })
        .get(),
    );
    if (row?.id) {
      await award({ module: "body", sourceId: row.id, reason: "weight.logged" });
    }
    revalidatePath("/body");
    revalidatePath("/dashboard");
    return { ok: true, id: row?.id };
  } catch {
    return fail("Could not save the weight. Try again.");
  }
}
