import { z } from "zod";
import { isValidISODate } from "@/lib/dates";
import { MAX_AMOUNT_PAISE } from "@/lib/money";

const isoDate = z.string().refine(isValidISODate, "Invalid calendar date");
const finType = z.enum(["income", "expense"]);

export const ingestTxnSchema = z.object({
  date: isoDate,
  amountPaise: z
    .number()
    .int()
    .positive("Amount must be more than zero.")
    .max(MAX_AMOUNT_PAISE, "That amount is too large."),
  type: finType,
  narration: z.string().trim().max(1000),
  reference: z.string().trim().max(160).nullish(),
  accountHint: z.string().trim().max(120).nullish(),
  balancePaise: z.number().int().nullish(),
  reconciled: z.boolean().optional(),
});

export const previewRequestSchema = z.object({
  accountId: z.string().min(1).nullable(),
  rows: z.array(ingestTxnSchema).min(1, "No rows to import").max(5000),
});

export const commitRowSchema = z.object({
  date: isoDate,
  narration: z.string().trim().max(1000),
  amountPaise: z
    .number()
    .int()
    .positive("Amount must be more than zero.")
    .max(MAX_AMOUNT_PAISE, "That amount is too large."),
  type: finType,
  categoryId: z.string().max(80).nullable(),
  importKey: z.string().trim().min(8).max(120),
  mode: z.enum(["transaction", "transfer"]),
  otherAccountId: z.string().max(80).nullable(),
});

export const commitRequestSchema = z.object({
  accountId: z.string().min(1).nullable(),
  rows: z.array(commitRowSchema).min(1, "No rows to import").max(5000),
});

export const categorizeRuleInputSchema = z.object({
  pattern: z
    .string()
    .trim()
    .min(1, "Enter a word or phrase from the narration.")
    .max(80, "Keep it under 80 characters"),
  match: z.enum(["contains", "starts_with"]),
  categoryId: z.string().min(1, "Choose a category."),
  priority: z.number().int().min(0).max(9000).optional(),
});
