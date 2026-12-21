import { z } from "zod";
import { isValidISODate } from "@/lib/dates";
import { CAS_TRANSACTION_TYPES } from "./types";

const isoDate = z.string().refine(isValidISODate, "Invalid calendar date");

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));

const nullableIsoDate = isoDate.nullable();

export const casTransactionSchema = z.object({
  type: z.enum(CAS_TRANSACTION_TYPES),
  description: z.string().max(1000).default(""),
  date: isoDate,
  amountPaise: z.number().int().min(0),
  units: z.number().min(0),
  nav: z.number().min(0).nullable(),
});

export const casSchemeSchema = z.object({
  folio: nullableText(120),
  amc: nullableText(160),
  name: z.string().trim().min(1).max(240),
  isin: nullableText(32),
  amfiCode: nullableText(16),
  units: z.number().min(0),
  nav: z.number().min(0).nullable(),
  valuePaise: z.number().int().min(0).nullable(),
  valuationDate: nullableIsoDate,
  transactions: z.array(casTransactionSchema).max(5000),
});

export const casStatementSchema = z.object({
  statementDate: nullableIsoDate,
  schemes: z.array(casSchemeSchema).max(500),
  unreadableLines: z.number().int().min(0),
});

export type CasStatementInput = z.infer<typeof casStatementSchema>;
