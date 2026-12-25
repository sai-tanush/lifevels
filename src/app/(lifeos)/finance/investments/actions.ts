"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { idSchema } from "@/lib/schemas/common";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import {
  LedgerError,
  createTransfer,
} from "@/server/services/accounts";
import {
  createHolding,
  deleteHolding,
  deleteValuation,
  getHolding,
  setHoldingArchived,
  updateHolding,
  upsertValuation,
} from "@/server/services/investments";
import type { InvestmentActionResult } from "@/components/finance/investments/types";
import {
  addToHoldingSchema,
  createHoldingInputSchema,
  updateHoldingInputSchema,
  upsertValuationSchema,
  withdrawFromHoldingSchema,
  type AddToHoldingValues,
  type CreateHoldingInputValues,
  type UpdateHoldingInputValues,
  type UpsertValuationValues,
  type WithdrawFromHoldingValues,
} from "./schema";
import { friendlyValidationMessage } from "@/lib/validation-messages";

const FINANCE_ROUTES = [
  "/finance",
  "/finance/accounts",
  "/finance/spending",
  "/finance/investments",
  "/finance/transactions",
  "/dashboard",
  "/analytics",
];

function revalidateInvestments(holdingId?: string) {
  for (const route of FINANCE_ROUTES) revalidatePath(route);
  revalidatePath("/finance/investments", "layout");
  if (holdingId) revalidatePath(`/finance/investments/${holdingId}`);
}

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return friendlyValidationMessage(error, { fallback: "Check the form and try again." });
}

function failure<T = undefined>(error: unknown, fallback: string): InvestmentActionResult<T> {
  if (error instanceof LedgerError) return { ok: false, error: error.message };
  return { ok: false, error: fallback };
}

async function todayInAppTz(): Promise<string> {
  const { timezone } = await getAppSettings();
  return todayISO(timezone);
}

const booleanSchema = z.boolean();
const idPayloadSchema = z.object({ id: idSchema });
const valuationDeleteSchema = z.object({
  id: idSchema,
  holdingId: idSchema.nullish(),
});
const archivePayloadSchema = z.object({
  id: idSchema,
  archived: booleanSchema,
});

export async function createHoldingAction(
  values: CreateHoldingInputValues,
): Promise<InvestmentActionResult<{ id: string }>> {
  const parsed = createHoldingInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const data = parsed.data;
  try {
    const today = await todayInAppTz();
    const holding = await createHolding({
      name: data.name,
      type: data.type,
      platform: data.platform,
      startDate: data.startDate,
      note: data.note,
    });
    try {
      if (data.alreadyInvestedPaise && data.alreadyInvestedPaise > 0) {
        await createTransfer({
          date: data.startDate ?? today,
          amountPaise: data.alreadyInvestedPaise,
          fromAccountId: null,
          fromPocketId: null,
          fromHoldingId: null,
          toAccountId: null,
          toPocketId: null,
          toHoldingId: holding.id,
          note: "Already invested",
        });
      }
      if (data.currentValuePaise != null) {
        await upsertValuation(holding.id, today, data.currentValuePaise, null);
      }
    } catch (error) {
      try {
        await deleteHolding(holding.id);
      } catch {
        // Best-effort cleanup; keep the original error.
      }
      throw error;
    }
    revalidateInvestments(holding.id);
    return {
      ok: true,
      data: { id: holding.id },
      message: `Added ${holding.name}.`,
    };
  } catch (error) {
    return failure<{ id: string }>(error, "Could not add the investment.");
  }
}

export async function updateHoldingAction(
  id: string,
  values: UpdateHoldingInputValues,
): Promise<InvestmentActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Missing investment." };
  const parsed = updateHoldingInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const row = await updateHolding(parsedId.data, parsed.data);
    if (!row) return { ok: false, error: "That investment no longer exists." };
    revalidateInvestments(parsedId.data);
    return { ok: true, message: "Saved." };
  } catch (error) {
    return failure(error, "Could not save the investment.");
  }
}

export async function setHoldingArchivedAction(
  id: string,
  archived: boolean,
): Promise<InvestmentActionResult> {
  const parsed = archivePayloadSchema.safeParse({ id, archived });
  if (!parsed.success) return { ok: false, error: "Missing investment." };
  try {
    await setHoldingArchived(parsed.data.id, parsed.data.archived);
    revalidateInvestments(parsed.data.id);
    return { ok: true, message: parsed.data.archived ? "Archived." : "Restored." };
  } catch (error) {
    return failure(error, "Could not update the investment.");
  }
}

export async function deleteHoldingAction(id: string): Promise<InvestmentActionResult> {
  const parsed = idPayloadSchema.safeParse({ id });
  if (!parsed.success) return { ok: false, error: "Missing investment." };
  try {
    await deleteHolding(parsed.data.id);
    revalidateInvestments(parsed.data.id);
    return { ok: true, message: "Deleted." };
  } catch (error) {
    return failure(error, "Could not delete the investment.");
  }
}

export async function addMoneyToHoldingAction(
  values: AddToHoldingValues,
): Promise<InvestmentActionResult> {
  const parsed = addToHoldingSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const data = parsed.data;
  if (data.sourcePocketId && !data.sourceAccountId) {
    return { ok: false, error: "Choose an account for that part." };
  }
  try {
    await createTransfer({
      date: data.date,
      amountPaise: data.amountPaise,
      fromAccountId: data.sourceAccountId,
      fromPocketId: data.sourceAccountId ? data.sourcePocketId : null,
      fromHoldingId: null,
      toAccountId: null,
      toPocketId: null,
      toHoldingId: data.holdingId,
      note: data.note,
    });
    revalidateInvestments(data.holdingId);
    return { ok: true, message: "Money added." };
  } catch (error) {
    return failure(error, "Could not add the money.");
  }
}

export async function withdrawFromHoldingAction(
  values: WithdrawFromHoldingValues,
): Promise<InvestmentActionResult> {
  const parsed = withdrawFromHoldingSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const data = parsed.data;
  try {
    await createTransfer({
      date: data.date,
      amountPaise: data.amountPaise,
      fromAccountId: null,
      fromPocketId: null,
      fromHoldingId: data.holdingId,
      toAccountId: data.toAccountId,
      toPocketId: null,
      toHoldingId: null,
      note: data.note,
    });
    revalidateInvestments(data.holdingId);
    return { ok: true, message: "Money withdrawn." };
  } catch (error) {
    return failure(error, "Could not withdraw the money.");
  }
}

export async function upsertValuationAction(
  values: UpsertValuationValues,
): Promise<InvestmentActionResult> {
  const parsed = upsertValuationSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const data = parsed.data;
  try {
    const holding = await getHolding(data.holdingId);
    if (!holding) return { ok: false, error: "That investment no longer exists." };
    await upsertValuation(data.holdingId, data.date, data.valuePaise, data.note);
    revalidateInvestments(data.holdingId);
    return { ok: true, message: "Value updated." };
  } catch (error) {
    return failure(error, "Could not save the value.");
  }
}

export async function deleteValuationAction(
  id: string,
  holdingId?: string,
): Promise<InvestmentActionResult> {
  const parsed = valuationDeleteSchema.safeParse({ id, holdingId });
  if (!parsed.success) return { ok: false, error: "Missing valuation." };
  try {
    await deleteValuation(parsed.data.id);
    revalidateInvestments(parsed.data.holdingId ?? undefined);
    return { ok: true, message: "Valuation removed." };
  } catch (error) {
    return failure(error, "Could not remove the valuation.");
  }
}
