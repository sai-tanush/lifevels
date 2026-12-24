"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { withActivity } from "@/server/admin/activity/record";
import {
  finCategories,
  recurringTransactions,
  savingsGoals,
  transactions,
} from "@/server/db/schema";
import type { FinType } from "@/server/db/schema";
import {
  LedgerError,
  createAccount,
  createPocket,
  createTransfer,
  deleteAccount,
  deletePocket,
  listAccounts,
  listPockets,
  setAccountArchived,
  setPocketArchived,
  updateAccount,
  updatePocket,
} from "@/server/services/accounts";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { assignLegacyTransactions } from "./accounts/legacy-assign";
import {
  addSavingsEntry,
  copyBudgetsFromMonth,
  createManyTransactions,
  createRecurring,
  createSavingsGoal,
  createTransaction,
  deleteBudget,
  deleteRecurring,
  deleteSavingsEntry,
  deleteSavingsGoal,
  deleteTransaction,
  restoreTransaction,
  updateRecurring,
  updateSavingsGoal,
  updateTransaction,
  upsertBudget,
  type RecurringInput,
  type TransactionInput,
} from "@/server/services/finance";
import type {
  AccountInputValues,
  BudgetInputValues,
  CategoryInputValues,
  ImportRowValues,
  LegacyAssignmentEntryValues,
  PocketInputValues,
  PocketUpdateValues,
  RecurringInputValues,
  SavingsEntryInputValues,
  SavingsGoalInputValues,
  TransactionInputValues,
  TransferInputValues,
} from "./schema";
import {
  accountInputSchema,
  budgetInputSchema,
  categoryInputSchema,
  importRowsSchema,
  legacyAssignmentSchema,
  pocketInputSchema,
  pocketUpdateSchema,
  recurringInputSchema,
  savingsEntryInputSchema,
  savingsGoalInputSchema,
  transactionInputSchema,
  transferInputSchema,
} from "./schema";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export type ActionResult<T = undefined> =
  | ({ ok: true; message?: string } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string };

function revalidateFinance() {
  for (const path of [
    "/finance",
    "/finance/accounts",
    "/finance/spending",
    "/finance/investments",
    "/finance/transactions",
    "/dashboard",
    "/analytics",
  ]) {
    revalidatePath(path);
  }
  revalidatePath("/finance", "layout");
}

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return friendlyValidationMessage(error, { fallback: "Check the form and try again." });
}

function toTransactionInput(values: TransactionInputValues): TransactionInput {
  return {
    date: values.date,
    amountPaise: values.amountPaise,
    type: values.type,
    categoryId: values.categoryId,
    account: values.account,
    accountId: values.accountId,
    pocketId: values.pocketId,
    note: values.note,
  };
}

export async function createTransactionAction(
  values: TransactionInputValues,
): Promise<ActionResult<{ id: string; date: string }>> {
  const parsed = transactionInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const row = await withActivity(
      parsed.data.type === "expense" ? "expense.logged" : "income.logged",
      () => createTransaction(toTransactionInput(parsed.data)),
    );
    revalidateFinance();
    return { ok: true, data: { id: row.id, date: row.date } };
  } catch {
    return { ok: false, error: "Could not save the transaction." };
  }
}

export async function updateTransactionAction(
  id: string,
  values: TransactionInputValues,
): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing transaction." };
  const parsed = transactionInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const row = await withActivity("transaction.updated", () => updateTransaction(id, toTransactionInput(parsed.data)));
    if (!row) return { ok: false, error: "That transaction no longer exists." };
    revalidateFinance();
    return { ok: true, message: "Saved." };
  } catch {
    return { ok: false, error: "Could not save the transaction." };
  }
}

export type UndoTransactionPayload = {
  id: string;
  date: string;
  amountPaise: number;
  type: FinType;
  categoryId: string | null;
  account: string | null;
  accountId: string | null;
  pocketId: string | null;
  note: string | null;
  recurringId: string | null;
  importKey?: string | null;
};

export async function deleteTransactionAction(
  id: string,
): Promise<ActionResult<{ transaction: UndoTransactionPayload }>> {
  if (!id) return { ok: false, error: "Missing transaction." };
  try {
    const row = await withActivity("transaction.deleted", () => deleteTransaction(id));
    if (!row) return { ok: false, error: "That transaction no longer exists." };
    revalidateFinance();
    return {
      ok: true,
      data: {
        transaction: {
          id: row.id,
          date: row.date,
          amountPaise: row.amountPaise,
          type: row.type,
          categoryId: row.categoryId,
          account: row.account,
          accountId: row.accountId,
          pocketId: row.pocketId,
          note: row.note,
          recurringId: row.recurringId,
          importKey: row.importKey,
        },
      },
    };
  } catch {
    return { ok: false, error: "Could not delete the transaction." };
  }
}

export async function restoreTransactionAction(payload: UndoTransactionPayload): Promise<ActionResult> {
  if (!payload?.id) return { ok: false, error: "Missing transaction." };
  try {
    await restoreTransaction({
      id: payload.id,
      date: payload.date,
      amountPaise: payload.amountPaise,
      type: payload.type,
      categoryId: payload.categoryId,
      account: payload.account,
      accountId: payload.accountId ?? null,
      pocketId: payload.pocketId ?? null,
      note: payload.note,
      recurringId: payload.recurringId,
      importKey: payload.importKey ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    revalidateFinance();
    return { ok: true, message: "Restored." };
  } catch {
    return { ok: false, error: "Could not restore the transaction." };
  }
}

export async function createCategoryAction(values: CategoryInputValues): Promise<ActionResult> {
  const db = await getDb();
  const parsed = categoryInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const duplicate = await db
      .select({ id: finCategories.id })
      .from(finCategories)
      .where(
        and(eq(finCategories.name, parsed.data.name), eq(finCategories.type, parsed.data.type)),
      )
      .limit(1);
    if (duplicate.length > 0) {
      return { ok: false, error: `A ${parsed.data.type} category named that already exists.` };
    }
    const [maxRow] = await db
      .select({ max: sql<number>`coalesce(max(${finCategories.sortOrder}), 0)` })
      .from(finCategories);
    await db.insert(finCategories).values({
      name: parsed.data.name,
      type: parsed.data.type,
      icon: parsed.data.icon || "circle",
      color: parsed.data.color,
      sortOrder: Number(maxRow?.max ?? 0) + 1,
    });
  } catch {
    return { ok: false, error: "Could not add the category." };
  }
  revalidateFinance();
  return { ok: true, message: `Added ${parsed.data.name}.` };
}

export async function updateCategoryAction(
  id: string,
  values: CategoryInputValues,
): Promise<ActionResult> {
  const db = await getDb();
  if (!id) return { ok: false, error: "Missing category." };
  const parsed = categoryInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const duplicate = await db
      .select({ id: finCategories.id })
      .from(finCategories)
      .where(
        and(
          eq(finCategories.name, parsed.data.name),
          eq(finCategories.type, parsed.data.type),
          ne(finCategories.id, id),
        ),
      )
      .limit(1);
    if (duplicate.length > 0) return { ok: false, error: "Another category already uses that name." };
    const [existing] = await db
      .select({ type: finCategories.type })
      .from(finCategories)
      .where(eq(finCategories.id, id))
      .limit(1);
    if (!existing) return { ok: false, error: "That category no longer exists." };
    // Changing the type of a category that already has transactions would make them inconsistent.
    if (existing.type !== parsed.data.type) {
      const [used] = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.categoryId, id))
        .limit(1);
      if (used) return { ok: false, error: "This category is in use; keep its type as is." };
    }
    await db
      .update(finCategories)
      .set({
        name: parsed.data.name,
        type: parsed.data.type,
        icon: parsed.data.icon || "circle",
        color: parsed.data.color,
        updatedAt: new Date(),
      })
      .where(eq(finCategories.id, id));
  } catch {
    return { ok: false, error: "Could not save the category." };
  }
  revalidateFinance();
  return { ok: true, message: "Saved." };
}

export async function deleteCategoryAction(id: string): Promise<ActionResult> {
  const db = await getDb();
  if (!id) return { ok: false, error: "Missing category." };
  try {
    await db.delete(finCategories).where(eq(finCategories.id, id));
  } catch {
    return { ok: false, error: "Could not delete the category." };
  }
  revalidateFinance();
  return { ok: true, message: "Deleted." };
}

function toRecurringInput(values: RecurringInputValues): RecurringInput {
  const dayOfMonth =
    values.frequency === "monthly"
      ? (values.dayOfMonth ?? Number(values.startDate.slice(8, 10)))
      : null;
  return {
    name: values.name,
    type: values.type,
    amountPaise: values.amountPaise,
    categoryId: values.categoryId,
    frequency: values.frequency,
    dayOfMonth,
    startDate: values.startDate,
    endDate: values.endDate ?? null,
    account: values.account,
    accountId: values.accountId,
    pocketId: values.pocketId,
    holdingId: values.holdingId,
    note: values.note,
    active: values.active,
  };
}

export async function createRecurringAction(values: RecurringInputValues): Promise<ActionResult> {
  const parsed = recurringInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    await createRecurring(toRecurringInput(parsed.data));
  } catch {
    return { ok: false, error: "Could not add the recurring item." };
  }
  revalidateFinance();
  return { ok: true, message: `Added ${parsed.data.name}.` };
}

export async function updateRecurringAction(
  id: string,
  values: RecurringInputValues,
): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing recurring item." };
  const parsed = recurringInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const row = await updateRecurring(id, toRecurringInput(parsed.data));
    if (!row) return { ok: false, error: "That recurring item no longer exists." };
  } catch {
    return { ok: false, error: "Could not save the recurring item." };
  }
  revalidateFinance();
  return { ok: true, message: "Saved." };
}

export async function deleteRecurringAction(id: string): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing recurring item." };
  try {
    await deleteRecurring(id);
  } catch {
    return { ok: false, error: "Could not delete the recurring item." };
  }
  revalidateFinance();
  return { ok: true, message: "Deleted." };
}

export async function toggleRecurringAction(id: string, active: boolean): Promise<ActionResult> {
  const db = await getDb();
  if (!id) return { ok: false, error: "Missing recurring item." };
  try {
    await db
      .update(recurringTransactions)
      .set({ active, updatedAt: new Date() })
      .where(eq(recurringTransactions.id, id));
  } catch {
    return { ok: false, error: "Could not update the recurring item." };
  }
  revalidateFinance();
  return { ok: true };
}

export async function setBudgetAction(values: BudgetInputValues): Promise<ActionResult> {
  const parsed = budgetInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    await withActivity("budget.updated", () => upsertBudget(parsed.data.categoryId, parsed.data.month, parsed.data.limitPaise));
  } catch {
    return { ok: false, error: "Could not save the budget." };
  }
  revalidateFinance();
  return { ok: true, message: "Saved." };
}

export async function deleteBudgetAction(id: string): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing budget." };
  try {
    await deleteBudget(id);
  } catch {
    return { ok: false, error: "Could not remove the budget." };
  }
  revalidateFinance();
  return { ok: true, message: "Removed." };
}

export async function copyLastMonthBudgetsAction(
  month: string,
): Promise<ActionResult<{ copied: number }>> {
  const parsed = budgetInputSchema.pick({ month: true }).safeParse({ month });
  if (!parsed.success) return { ok: false, error: "Invalid month." };
  try {
    const [y, m] = parsed.data.month.split("-").map(Number);
    const prevDate = new Date(Date.UTC(y, m - 2, 1));
    const prevMonth = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, "0")}`;
    const copied = await copyBudgetsFromMonth(prevMonth, parsed.data.month);
    revalidateFinance();
    return {
      ok: true,
      data: { copied },
      message: copied > 0 ? `Copied ${copied} budget${copied === 1 ? "" : "s"}.` : "Nothing new to copy.",
    };
  } catch {
    return { ok: false, error: "Could not copy last month's budgets." };
  }
}

export async function createSavingsGoalAction(values: SavingsGoalInputValues): Promise<ActionResult> {
  const parsed = savingsGoalInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    await createSavingsGoal({
      name: parsed.data.name,
      targetPaise: parsed.data.targetPaise,
      deadline: parsed.data.deadline ?? null,
      note: parsed.data.note,
    });
  } catch {
    return { ok: false, error: "Could not create the savings goal." };
  }
  revalidateFinance();
  return { ok: true, message: `Created ${parsed.data.name}.` };
}

export async function updateSavingsGoalAction(
  id: string,
  values: SavingsGoalInputValues,
): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing goal." };
  const parsed = savingsGoalInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const row = await updateSavingsGoal(id, {
      name: parsed.data.name,
      targetPaise: parsed.data.targetPaise,
      deadline: parsed.data.deadline ?? null,
      note: parsed.data.note,
    });
    if (!row) return { ok: false, error: "That goal no longer exists." };
  } catch {
    return { ok: false, error: "Could not save the goal." };
  }
  revalidateFinance();
  return { ok: true, message: "Saved." };
}

export async function deleteSavingsGoalAction(id: string): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing goal." };
  try {
    await deleteSavingsGoal(id);
  } catch {
    return { ok: false, error: "Could not delete the goal." };
  }
  revalidateFinance();
  return { ok: true, message: "Deleted." };
}

export async function addSavingsEntryAction(values: SavingsEntryInputValues): Promise<ActionResult> {
  const db = await getDb();
  const parsed = savingsEntryInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const [goal] = await db
      .select({ id: savingsGoals.id })
      .from(savingsGoals)
      .where(eq(savingsGoals.id, parsed.data.goalId))
      .limit(1);
    if (!goal) return { ok: false, error: "That goal no longer exists." };
    await withActivity("savings.logged", () => addSavingsEntry(parsed.data.goalId, parsed.data.date, parsed.data.amountPaise, parsed.data.note));
  } catch {
    return { ok: false, error: "Could not add the contribution." };
  }
  revalidateFinance();
  return { ok: true, message: "Contribution added." };
}

export async function deleteSavingsEntryAction(id: string): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing contribution." };
  try {
    await deleteSavingsEntry(id);
  } catch {
    return { ok: false, error: "Could not delete the contribution." };
  }
  revalidateFinance();
  return { ok: true, message: "Removed." };
}

export async function importTransactionsAction(rows: ImportRowValues[]): Promise<ActionResult<{ imported: number }>> {
  const parsed = importRowsSchema.safeParse(rows);
  if (!parsed.success) {
    return {
      ok: false,
      error: friendlyValidationMessage(parsed.error, {
        fallback: "Check the rows and try again.",
      }),
    };
  }
  try {
    const imported = await withActivity("import.run", () =>
      createManyTransactions(
        parsed.data.map((row) => ({
          date: row.date,
          amountPaise: row.amountPaise,
          type: row.type,
          categoryId: row.categoryId,
          account: row.accountId ? null : "Bank",
          accountId: row.accountId,
          note: row.note || null,
        })),
      ),
    );
    revalidateFinance();
    return { ok: true, data: { imported }, message: `Imported ${imported} transaction${imported === 1 ? "" : "s"}.` };
  } catch {
    return { ok: false, error: "Could not import the transactions." };
  }
}

/* -------------------------------------------------------------------------- */
/* Accounts, pockets and transfers                                            */
/* -------------------------------------------------------------------------- */

function isDuplicateError(error: unknown): boolean {
  return error instanceof Error && /unique/i.test(error.message);
}

export async function createAccountAction(values: AccountInputValues): Promise<ActionResult> {
  const parsed = accountInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const existing = await listAccounts({ includeArchived: true });
    if (existing.some((account) => account.name === parsed.data.name)) {
      return { ok: false, error: "An account with that name already exists." };
    }
    await withActivity("account.updated", () => createAccount(parsed.data));
  } catch (error) {
    if (isDuplicateError(error)) {
      return { ok: false, error: "An account with that name already exists." };
    }
    return { ok: false, error: "Could not save the account." };
  }
  revalidateFinance();
  return { ok: true, message: `Added ${parsed.data.name}.` };
}

export async function updateAccountAction(
  id: string,
  values: AccountInputValues,
): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing account." };
  const parsed = accountInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const existing = await listAccounts({ includeArchived: true });
    if (existing.some((account) => account.name === parsed.data.name && account.id !== id)) {
      return { ok: false, error: "An account with that name already exists." };
    }
    const row = await updateAccount(id, parsed.data);
    if (!row) return { ok: false, error: "That account no longer exists." };
  } catch (error) {
    if (isDuplicateError(error)) {
      return { ok: false, error: "An account with that name already exists." };
    }
    return { ok: false, error: "Could not save the account." };
  }
  revalidateFinance();
  return { ok: true, message: "Account saved." };
}

export async function setAccountArchivedAction(
  id: string,
  archived: boolean,
): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing account." };
  try {
    await setAccountArchived(id, archived);
  } catch {
    return { ok: false, error: "Could not update the account." };
  }
  revalidateFinance();
  return { ok: true, message: archived ? "Account archived." : "Account restored." };
}

export async function deleteAccountAction(id: string): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing account." };
  try {
    await deleteAccount(id);
  } catch {
    return { ok: false, error: "Could not delete the account." };
  }
  revalidateFinance();
  return { ok: true, message: "Account deleted." };
}

export async function createPocketAction(values: PocketInputValues): Promise<ActionResult> {
  const parsed = pocketInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const existing = await listPockets({
      accountId: parsed.data.accountId,
      includeArchived: true,
    });
    if (existing.some((pocket) => pocket.name === parsed.data.name)) {
      return { ok: false, error: "A part with that name already exists." };
    }
    await createPocket(parsed.data);
  } catch (error) {
    if (isDuplicateError(error)) {
      return { ok: false, error: "A part with that name already exists." };
    }
    return { ok: false, error: "Could not save the part." };
  }
  revalidateFinance();
  return { ok: true, message: `Added ${parsed.data.name}.` };
}

export async function updatePocketAction(
  id: string,
  values: PocketUpdateValues,
): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing part." };
  const parsed = pocketUpdateSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const row = await updatePocket(id, parsed.data);
    if (!row) return { ok: false, error: "That part no longer exists." };
  } catch (error) {
    if (isDuplicateError(error)) {
      return { ok: false, error: "A part with that name already exists." };
    }
    return { ok: false, error: "Could not save the part." };
  }
  revalidateFinance();
  return { ok: true, message: "Part saved." };
}

export async function setPocketArchivedAction(
  id: string,
  archived: boolean,
): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing part." };
  try {
    await setPocketArchived(id, archived);
  } catch {
    return { ok: false, error: "Could not update the part." };
  }
  revalidateFinance();
  return { ok: true, message: archived ? "Part archived." : "Part restored." };
}

export async function deletePocketAction(id: string): Promise<ActionResult> {
  if (!id) return { ok: false, error: "Missing part." };
  try {
    await deletePocket(id);
  } catch {
    return { ok: false, error: "Could not delete the part." };
  }
  revalidateFinance();
  return { ok: true, message: "Part deleted." };
}

export async function createTransferAction(values: TransferInputValues): Promise<ActionResult> {
  const parsed = transferInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    await createTransfer(parsed.data);
  } catch (error) {
    if (error instanceof LedgerError) return { ok: false, error: error.message };
    return { ok: false, error: "Could not move the money." };
  }
  revalidateFinance();
  return { ok: true, message: "Money moved." };
}

export async function assignLegacyTransactionsAction(
  entries: LegacyAssignmentEntryValues[],
): Promise<ActionResult<{ assigned: number; createdAccounts: number }>> {
  const parsed = legacyAssignmentSchema.safeParse(entries);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const { timezone } = await getAppSettings();
    const result = await assignLegacyTransactions(parsed.data, todayISO(timezone));
    if (result.assigned === 0) return { ok: false, error: "No transactions were changed." };
    revalidateFinance();
    return {
      ok: true,
      data: result,
      message: `Assigned ${result.assigned} transaction${result.assigned === 1 ? "" : "s"}.`,
    };
  } catch (error) {
    if (isDuplicateError(error)) {
      return { ok: false, error: "An account with that name already exists." };
    }
    return { ok: false, error: "Could not assign the transactions." };
  }
}
