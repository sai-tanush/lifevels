import { z } from "zod";
import { rupeesToPaise } from "@/lib/money";
import { ToolError } from "./errors";

/** Hard cap for one agent money action: ₹1,00,00,000. */
export const MAX_AGENT_RUPEES = 100_000_000;

export const rupeeAmountSchema = z
  .number()
  .finite("Enter an amount in rupees.")
  .positive("Amount must be more than zero. Call ask_user to confirm the amount.")
  .max(MAX_AGENT_RUPEES, "Amount is too large. Call ask_user to confirm the amount.")
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    "Use at most 2 decimal places.",
  );

/** The single place agent rupee amounts become integer paise. */
export function rupeesToPaiseAmount(rupees: number): number {
  if (typeof rupees !== "number" || !Number.isFinite(rupees)) {
    throw new ToolError("Enter an amount in rupees.");
  }
  if (rupees <= 0) throw new ToolError("Amount must be more than zero.");
  if (rupees > MAX_AGENT_RUPEES) throw new ToolError("Amount is too large.");
  const scaled = rupees * 100;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    throw new ToolError("Use at most 2 decimal places.");
  }
  return rupeesToPaise(rupees);
}
