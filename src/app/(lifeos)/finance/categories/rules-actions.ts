"use server";

import { revalidatePath } from "next/cache";
import {
  createCategorizeRule,
  deleteCategorizeRule,
  updateCategorizeRule,
} from "@/server/services/ingest/rules";
import { categorizeRuleInputSchema } from "@/server/services/ingest/schema";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export type RuleActionResult = { ok: true; message?: string } | { ok: false; error: string };

function revalidate() {
  revalidatePath("/finance/categories");
  revalidatePath("/finance/import");
}

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return friendlyValidationMessage(error, { fallback: "Check the rule and try again." });
}

export async function createCategorizeRuleAction(values: {
  pattern: string;
  match: "contains" | "starts_with";
  categoryId: string;
  priority?: number;
}): Promise<RuleActionResult> {
  const parsed = categorizeRuleInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    await createCategorizeRule(parsed.data);
  } catch (error) {
    if (error instanceof Error && /category/i.test(error.message)) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Could not save that rule." };
  }
  revalidate();
  return { ok: true, message: "Rule saved." };
}

export async function updateCategorizeRuleAction(
  id: string,
  values: {
    pattern: string;
    match: "contains" | "starts_with";
    categoryId: string;
    priority?: number;
  },
): Promise<RuleActionResult> {
  if (!id) return { ok: false, error: "Missing rule." };
  const parsed = categorizeRuleInputSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const row = await updateCategorizeRule(id, parsed.data);
    if (!row) return { ok: false, error: "That rule no longer exists." };
  } catch (error) {
    if (error instanceof Error && /category/i.test(error.message)) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Could not save that rule." };
  }
  revalidate();
  return { ok: true, message: "Rule saved." };
}

export async function deleteCategorizeRuleAction(id: string): Promise<RuleActionResult> {
  if (!id) return { ok: false, error: "Missing rule." };
  try {
    await deleteCategorizeRule(id);
  } catch {
    return { ok: false, error: "Could not delete that rule." };
  }
  revalidate();
  return { ok: true, message: "Rule deleted." };
}
