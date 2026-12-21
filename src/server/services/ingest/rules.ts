import { asc, eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  categorizeRules,
  finCategories,
  type CategorizeMatch,
  type CategorizeRuleRow,
} from "@/server/db/schema";

export type CategorizeRuleInput = {
  pattern: string;
  match: CategorizeMatch;
  categoryId: string;
  priority?: number;
};

export async function listCategorizeRules(): Promise<CategorizeRuleRow[]> {
  const db = await getDb();
  return db
    .select()
    .from(categorizeRules)
    .orderBy(asc(categorizeRules.priority), asc(categorizeRules.createdAt));
}

async function assertCategoryExists(categoryId: string): Promise<void> {
  const db = await getDb();
  const [row] = await db
    .select({ id: finCategories.id })
    .from(finCategories)
    .where(eq(finCategories.id, categoryId))
    .limit(1);
  if (!row) throw new Error("That category no longer exists.");
}

export async function createCategorizeRule(
  input: CategorizeRuleInput,
): Promise<CategorizeRuleRow> {
  const db = await getDb();
  await assertCategoryExists(input.categoryId);
  const [row] = await db
    .insert(categorizeRules)
    .values({
      pattern: input.pattern.trim(),
      match: input.match,
      categoryId: input.categoryId,
      priority: input.priority ?? 100,
    })
    .returning();
  return row;
}

export async function updateCategorizeRule(
  id: string,
  input: CategorizeRuleInput,
): Promise<CategorizeRuleRow | null> {
  const db = await getDb();
  await assertCategoryExists(input.categoryId);
  const [row] = await db
    .update(categorizeRules)
    .set({
      pattern: input.pattern.trim(),
      match: input.match,
      categoryId: input.categoryId,
      priority: input.priority ?? 100,
    })
    .where(eq(categorizeRules.id, id))
    .returning();
  return row ?? null;
}

export async function deleteCategorizeRule(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(categorizeRules).where(eq(categorizeRules.id, id));
}
