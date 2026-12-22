const wholeNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Format a 0–100 percentage with consistent integer precision, e.g. 97.3 → "97%". */
export function formatPercent(value: number): string {
  return `${wholeNumber.format(Math.round(value))}%`;
}
