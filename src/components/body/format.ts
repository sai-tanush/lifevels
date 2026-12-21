export function formatMetric(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
}

export function formatDelta(value: number, unit: string): string {
  const rounded = Math.round(value * 100) / 100;
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "±";
  const abs = formatMetric(Math.abs(rounded));
  return `${sign}${abs}${unit && unit !== "%" ? ` ${unit}` : unit}`;
}


