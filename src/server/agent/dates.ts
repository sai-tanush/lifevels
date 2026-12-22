import { addDays, isValidISODate, type ISODate } from "@/lib/dates";
import { ToolError } from "./errors";
import type { ToolContext } from "./registry";

const RELATIVE_DAYS: Record<string, number> = { yesterday: -1, today: 0, tomorrow: 1 };

/** Resolves "today", "tomorrow", "yesterday" or an ISO date in the user's timezone. */
export function resolveAgentDate(
  value: string | null | undefined,
  context: Pick<ToolContext, "today">,
  label = "date",
): ISODate {
  const raw = (value ?? "today").trim().toLowerCase();
  const offset = RELATIVE_DAYS[raw];
  if (offset !== undefined) return addDays(context.today, offset);
  if (!isValidISODate(raw)) {
    throw new ToolError(`Use a valid ${label} like today, tomorrow, yesterday or YYYY-MM-DD.`);
  }
  return raw;
}

export function resolveOptionalAgentDate(
  value: string | null | undefined,
  context: Pick<ToolContext, "today">,
  label = "date",
): ISODate | null {
  if (value == null || value.trim() === "") return null;
  return resolveAgentDate(value, context, label);
}
