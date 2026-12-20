export const PAISE_PER_RUPEE = 100;

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * PAISE_PER_RUPEE);
}

export function paiseToRupees(paise: number): number {
  return paise / PAISE_PER_RUPEE;
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export type FormatINROptions = {
  /** Show paise (two decimals). Defaults to false. */
  decimals?: boolean;
  /** Use compact Indian units: ₹1.2L, ₹3.4Cr. Defaults to false. */
  compact?: boolean;
  /** Render an explicit leading + for positive values. Defaults to false. */
  signed?: boolean;
};

/**
 * Format an integer paise amount as Indian rupees with Indian digit grouping
 * (e.g. paise 12500000 → "₹1,25,000"). Compact mode uses ₹1.2L / ₹3.4Cr.
 */
export function formatINR(paise: number, options: FormatINROptions = {}): string {
  const { decimals = false, compact = false, signed = false } = options;
  const value = paise / PAISE_PER_RUPEE;
  const sign = value < 0 ? "-" : signed && value > 0 ? "+" : "";
  const abs = Math.abs(value);

  if (compact) {
    const formatted = compactRupees(abs);
    return `${sign}${formatted}`;
  }

  const formatter = decimals ? inrDecimalFormatter : inrFormatter;
  const rendered = formatter.format(abs);
  return `${sign}${rendered}`;
}

function compactRupees(absRupees: number): string {
  const trim = (n: number) => {
    const fixed = n >= 100 ? n.toFixed(0) : n.toFixed(1);
    return fixed.replace(/\.0$/, "");
  };
  if (absRupees >= 1_00_00_000) return `₹${trim(absRupees / 1_00_00_000)}Cr`;
  if (absRupees >= 1_00_000) return `₹${trim(absRupees / 1_00_000)}L`;
  if (absRupees >= 1_000) return `₹${trim(absRupees / 1_000)}K`;
  return `₹${Math.round(absRupees)}`;
}

/** Sum integer paise safely. */
export function sumPaise(amounts: Array<number | null | undefined>): number {
  return amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0);
}

/** Parse a user-entered rupee amount ("1,250.50", "₹1250") into integer paise. Returns null if invalid. */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return rupeesToPaise(value);
}
