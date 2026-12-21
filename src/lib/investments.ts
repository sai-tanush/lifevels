import type { FinAccountType } from "@/server/db/schema";

export const ACCOUNT_TYPE_LABELS: Record<FinAccountType, string> = {
  savings: "Savings",
  current: "Current",
  credit_card: "Credit card",
  cash: "Cash",
  wallet: "Wallet",
  other: "Other",
};

/**
 * Suggested holding types. `inv_holdings.type` is free text, so any other
 * value the user types is kept and shown as-is.
 */
export const INVESTMENT_TYPES = [
  { value: "mutual_fund", label: "Mutual fund / SIP" },
  { value: "stock", label: "Stocks" },
  { value: "fd", label: "Fixed deposit" },
  { value: "rd", label: "Recurring deposit" },
  { value: "ppf", label: "PPF" },
  { value: "epf", label: "EPF" },
  { value: "nps", label: "NPS" },
  { value: "gold", label: "Gold" },
  { value: "crypto", label: "Crypto" },
  { value: "bond", label: "Bonds" },
  { value: "real_estate", label: "Real estate" },
  { value: "other", label: "Other" },
] as const;

const TYPE_LABELS = new Map<string, string>(INVESTMENT_TYPES.map((t) => [t.value, t.label]));

export function investmentTypeLabel(type: string): string {
  return TYPE_LABELS.get(type) ?? type;
}

/** Gain as a percentage of the amount invested; null when nothing is invested. */
export function gainPct(investedPaise: number, valuePaise: number): number | null {
  if (investedPaise <= 0) return null;
  return Math.round(((valuePaise - investedPaise) / investedPaise) * 1000) / 10;
}
