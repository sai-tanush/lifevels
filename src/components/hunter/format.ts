const NUM_FORMAT = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function formatNumber(value: number, fractionDigits?: number): string {
  if (!Number.isFinite(value)) return "0";
  if (fractionDigits === undefined) return NUM_FORMAT.format(value);
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: fractionDigits,
  }).format(value);
}

export function formatWeight(value: number): string {
  return `${formatNumber(Math.round(value * 10) / 10)} kg`;
}

export function formatDurationMin(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export const METRIC_LABELS: Record<string, string> = {
  weight: "Max weight",
  one_rm: "Est. 1RM",
  reps: "Max reps",
  distance: "Max distance",
  duration: "Longest hold",
};

export function formatMetricValue(metric: string, value: number): string {
  if (metric === "weight" || metric === "one_rm") return `${formatNumber(Math.round(value * 10) / 10)} kg`;
  if (metric === "distance") return `${formatNumber(Math.round(value * 100) / 100)} km`;
  if (metric === "duration") return `${formatNumber(value)} sec`;
  return formatNumber(value);
}

export function formatSetSummary(set: {
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
  distanceKm: number | null;
}): string {
  const parts: string[] = [];
  if (set.reps != null && set.reps > 0) {
    parts.push(
      set.weightKg != null && set.weightKg > 0
        ? `${set.reps} × ${formatNumber(set.weightKg)} kg`
        : `${set.reps} reps`,
    );
  } else if (set.weightKg != null && set.weightKg > 0) {
    parts.push(`${formatNumber(set.weightKg)} kg`);
  }
  if (set.distanceKm != null && set.distanceKm > 0) {
    parts.push(`${formatNumber(set.distanceKm)} km`);
  }
  if (set.durationSec != null && set.durationSec > 0) {
    const minutes = Math.round((set.durationSec / 60) * 10) / 10;
    parts.push(`${formatNumber(minutes)} min`);
  }
  return parts.join(" · ") || "—";
}
