import type { Rank } from "@/lib/xp";

export type ScalableRequirement = {
  exercise: string;
  target: number;
  unit: string;
};

export const RANK_SCALE: Record<Rank, number> = {
  E: 1,
  D: 1.15,
  C: 1.3,
  B: 1.5,
  A: 1.75,
  S: 2,
};

export const RANK_SCALE_ORDER: Array<{ rank: Rank; factor: number }> = [
  { rank: "E", factor: RANK_SCALE.E },
  { rank: "D", factor: RANK_SCALE.D },
  { rank: "C", factor: RANK_SCALE.C },
  { rank: "B", factor: RANK_SCALE.B },
  { rank: "A", factor: RANK_SCALE.A },
  { rank: "S", factor: RANK_SCALE.S },
];

export function scaleTarget(raw: number, unit: string): number {
  if (unit === "km") return Math.max(0.5, Math.round(raw * 2) / 2);
  if (unit === "min") return Math.max(1, Math.round(raw * 2) / 2);
  if (unit === "sec") return Math.max(5, Math.round(raw / 5) * 5);
  return Math.max(5, Math.round(raw / 5) * 5);
}

export function scaleRequirements<T extends ScalableRequirement>(
  requirements: T[],
  rank: Rank,
): T[] {
  const factor = RANK_SCALE[rank];
  return requirements.map((req) => ({
    ...req,
    target: scaleTarget(req.target * factor, req.unit),
  }));
}

export function formatRankScale(factor: number): string {
  return Number.isInteger(factor) ? String(factor) : factor.toFixed(2).replace(/0$/, "");
}
