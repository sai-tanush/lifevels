"use server";

import { z } from "zod";
import { isoDateSchema } from "@/lib/schemas/common";
import { getFinanceInsights, type FinanceInsights } from "@/server/services/finance-insights";

const rangeSchema = z
  .object({ start: isoDateSchema, end: isoDateSchema })
  .refine((value) => value.start <= value.end, { message: "Invalid date range." });

export async function loadFinanceInsightsAction(
  start: string,
  end: string,
): Promise<FinanceInsights> {
  const parsed = rangeSchema.safeParse({ start, end });
  if (!parsed.success) throw new Error("Invalid date range.");
  return getFinanceInsights({ start: parsed.data.start, end: parsed.data.end });
}
