import { z } from "zod";
import { AREA_COLOR_NAMES } from "@/lib/area-colors";
import { isValidISODate, todayISO } from "@/lib/dates";
import { MAX_AMOUNT_PAISE } from "@/lib/money";

export const idSchema = z.string().min(1, "Required");

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((value) => isValidISODate(value), "Invalid calendar date");

export const isoMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");

export const requiredText = (max = 200) =>
  z.string().trim().min(1, "Required").max(max, `Keep it under ${max} characters`);

export const optionalText = (max = 1000) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((value) => (value ? value : undefined));

export const areaColorSchema = z.enum(AREA_COLOR_NAMES);

export const areaSchema = z.object({
  name: requiredText(60),
  icon: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => (value ? value : "circle")),
  color: areaColorSchema.default("gray"),
  description: optionalText(240),
});

export const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
export const taskStatusSchema = z.enum(["todo", "in_progress", "done", "cancelled"]);
export const goalLevelSchema = z.enum(["year", "quarter", "month", "week"]);
export const goalStatusSchema = z.enum(["active", "completed", "paused", "archived"]);

/** Non-negative integer paise, capped at Rs 100 crore. */
export const paiseSchema = z
  .number()
  .int()
  .min(0, "Amount can't be negative.")
  .max(MAX_AMOUNT_PAISE, "That amount is too large.");

/** Month key for the current IST month. */
export const currentMonthKey = () => todayISO().slice(0, 7);
