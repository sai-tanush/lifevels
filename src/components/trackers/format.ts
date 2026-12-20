export function formatValue(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
}

export function formatHoursMinutes(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function suggestedQuickValue(targetValue: number | null, targetPeriod: string): string {
  if (targetValue == null || !(targetValue > 0)) return "";
  if (targetPeriod === "day") return String(Math.round(targetValue * 10) / 10);
  if (targetPeriod === "week") return String(Math.round((targetValue / 7) * 10) / 10);
  return String(Math.round((targetValue / 30) * 10) / 10);
}
