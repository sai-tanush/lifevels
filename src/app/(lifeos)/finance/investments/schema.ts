import { z } from "zod";
import { idSchema, isoDateSchema, paiseSchema } from "@/lib/schemas/common";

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

export const holdingFieldsSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80, "Keep it under 80 characters"),
  type: z.string().trim().min(1, "Choose a type").max(40, "Keep the type under 40 characters"),
  platform: nullableText(80),
  startDate: z.preprocess(
    (value) => (value === "" || value == null ? null : value),
    isoDateSchema.nullable(),
  ),
  note: nullableText(240),
});

export const createHoldingInputSchema = holdingFieldsSchema.extend({
  alreadyInvestedPaise: paiseSchema.nullish(),
  currentValuePaise: paiseSchema.nullish(),
});

export const updateHoldingInputSchema = holdingFieldsSchema;

const transferBaseSchema = z.object({
  holdingId: idSchema,
  date: isoDateSchema,
  amountPaise: paiseSchema.refine((value) => value > 0, "Amount must be more than zero."),
  note: nullableText(200),
});

export const addToHoldingSchema = transferBaseSchema.extend({
  sourceAccountId: nullableId,
  sourcePocketId: nullableId,
});

export const withdrawFromHoldingSchema = transferBaseSchema.extend({
  toAccountId: idSchema,
});

export const upsertValuationSchema = z.object({
  holdingId: idSchema,
  date: isoDateSchema,
  valuePaise: paiseSchema,
  note: nullableText(200),
});

export type HoldingFieldsValues = z.infer<typeof holdingFieldsSchema>;
export type CreateHoldingInputValues = z.infer<typeof createHoldingInputSchema>;
export type UpdateHoldingInputValues = z.infer<typeof updateHoldingInputSchema>;
export type AddToHoldingValues = z.infer<typeof addToHoldingSchema>;
export type WithdrawFromHoldingValues = z.infer<typeof withdrawFromHoldingSchema>;
export type UpsertValuationValues = z.infer<typeof upsertValuationSchema>;
