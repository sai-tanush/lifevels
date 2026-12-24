import { z } from "zod";
import { areaColorSchema, idSchema, isoDateSchema, isoMonthSchema, paiseSchema } from "@/lib/schemas/common";
import { MAX_AMOUNT_PAISE } from "@/lib/money";

export const finTypeSchema = z.enum(["income", "expense"]);

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .nullish()
    .transform((value) => (value ? value : null));

const nullableId = z
  .string()
  .trim()
  .max(80)
  .nullish()
  .transform((value) => (value ? value : null));

export const accountSchema = z
  .string()
  .trim()
  .max(40)
  .nullish()
  .transform((value) => (value ? value : null));

export const accountTypeSchema = z.enum([
  "savings",
  "current",
  "credit_card",
  "cash",
  "wallet",
  "other",
]);

export const pocketOwnershipSchema = z.enum(["mine", "others"]);

export const transactionInputSchema = z.object({
  date: isoDateSchema,
  amountPaise: paiseSchema.refine((value) => value > 0, "Amount must be more than zero"),
  type: finTypeSchema,
  categoryId: nullableId,
  account: accountSchema,
  accountId: nullableId.optional(),
  pocketId: nullableId.optional(),
  note: nullableText(200),
});

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  type: finTypeSchema,
  icon: z.string().trim().max(40).default("circle"),
  color: areaColorSchema.default("gray"),
});

export const recurringInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  type: finTypeSchema,
  amountPaise: paiseSchema.refine((value) => value > 0, "Amount must be more than zero"),
  categoryId: nullableId,
  frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
  dayOfMonth: z.coerce.number().int().min(1).max(31).nullish(),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullish(),
  account: accountSchema,
  accountId: nullableId.optional(),
  pocketId: nullableId.optional(),
  holdingId: nullableId.optional(),
  note: nullableText(200),
  active: z.boolean().default(true),
});

export const accountInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Keep it under 60 characters"),
  type: accountTypeSchema,
  institution: nullableText(80),
  last4: z
    .string()
    .trim()
    .max(4, "Use the last 4 digits")
    .nullish()
    .transform((value) => (value ? value : null))
    .refine((value) => value === null || /^\d{4}$/.test(value), "Use the last 4 digits"),
  openingBalancePaise: z
    .number()
    .int()
    .min(-MAX_AMOUNT_PAISE, "That amount is too large.")
    .max(MAX_AMOUNT_PAISE, "That amount is too large."),
  openingDate: isoDateSchema,
  color: areaColorSchema.default("gray"),
  note: nullableText(200),
});

export const pocketInputSchema = z.object({
  accountId: idSchema,
  name: z.string().trim().min(1, "Name is required").max(60, "Keep it under 60 characters"),
  ownership: pocketOwnershipSchema.default("mine"),
  openingPaise: paiseSchema,
  note: nullableText(200),
});

export const pocketUpdateSchema = pocketInputSchema.omit({ accountId: true });

export const transferInputSchema = z.object({
  date: isoDateSchema,
  amountPaise: paiseSchema.refine((value) => value > 0, "Amount must be more than zero"),
  fromAccountId: nullableId,
  fromPocketId: nullableId,
  fromHoldingId: nullableId,
  toAccountId: nullableId,
  toPocketId: nullableId,
  toHoldingId: nullableId,
  note: nullableText(200),
});

export const legacyAssignmentEntrySchema = z.object({
  label: z.string().max(120),
  accountId: nullableId,
  newAccountName: z
    .string()
    .trim()
    .max(60, "Keep it under 60 characters")
    .nullish()
    .transform((value) => (value ? value : null)),
});

export const legacyAssignmentSchema = z
  .array(legacyAssignmentEntrySchema)
  .min(1, "Choose an account for at least one label.")
  .max(100);

export const budgetInputSchema = z.object({
  categoryId: idSchema,
  month: isoMonthSchema,
  limitPaise: paiseSchema.refine((value) => value > 0, "Limit must be more than zero"),
});

export const savingsGoalInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  targetPaise: paiseSchema.refine((value) => value > 0, "Target must be more than zero"),
  deadline: z.preprocess(
    (value) => (value === "" || value == null ? null : value),
    isoDateSchema.nullable(),
  ),
  note: nullableText(240),
});

export const savingsEntryInputSchema = z.object({
  goalId: idSchema,
  date: isoDateSchema,
  amountPaise: paiseSchema.refine((value) => value > 0, "Amount must be more than zero"),
  note: nullableText(200),
});

export const importRowSchema = z.object({
  date: isoDateSchema,
  note: z.string().trim().max(200),
  amountPaise: paiseSchema.refine((value) => value > 0, "Amount must be more than zero"),
  type: finTypeSchema,
  categoryId: nullableId,
  accountId: nullableId.optional(),
});

export const importRowsSchema = z.array(importRowSchema).min(1, "No rows to import").max(3000);

export type TransactionInputValues = z.infer<typeof transactionInputSchema>;
export type CategoryInputValues = z.infer<typeof categoryInputSchema>;
export type RecurringInputValues = z.infer<typeof recurringInputSchema>;
export type BudgetInputValues = z.infer<typeof budgetInputSchema>;
export type SavingsGoalInputValues = z.infer<typeof savingsGoalInputSchema>;
export type SavingsEntryInputValues = z.infer<typeof savingsEntryInputSchema>;
export type ImportRowValues = z.infer<typeof importRowSchema>;
export type AccountInputValues = z.infer<typeof accountInputSchema>;
export type PocketInputValues = z.infer<typeof pocketInputSchema>;
export type PocketUpdateValues = z.infer<typeof pocketUpdateSchema>;
export type TransferInputValues = z.infer<typeof transferInputSchema>;
export type LegacyAssignmentEntryValues = z.infer<typeof legacyAssignmentEntrySchema>;
