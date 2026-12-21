import type { Rank } from "@/lib/xp";

export type { Rank };

/** XP required to advance from `level` to `level + 1`: round(100 × level^1.5). */
export function xpForLevel(level: number): number {
  const safe = Math.max(1, Math.floor(level));
  return Math.round(100 * Math.pow(safe, 1.5));
}

export const RANKS: Rank[] = ["E", "D", "C", "B", "A", "S"];

export const RANK_RANGES: Record<Rank, { min: number; max: number | null }> = {
  E: { min: 1, max: 9 },
  D: { min: 10, max: 19 },
  C: { min: 20, max: 34 },
  B: { min: 35, max: 49 },
  A: { min: 50, max: 69 },
  S: { min: 70, max: null },
};

/** Original titles for the Hunter System ranks (no borrowed names). */
export const RANK_TITLES: Record<Rank, string> = {
  E: "Initiate",
  D: "Awakened",
  C: "Ranger",
  B: "Vanguard",
  A: "Duskblade",
  S: "Ascendant",
};

export const RANK_COLORS: Record<Rank, string> = {
  E: "#8A94A6",
  D: "#4ADE80",
  C: "#3FA9FF",
  B: "#B57BFF",
  A: "#FF9F45",
  S: "#FF4D5E",
};

export function rankForLevel(level: number): Rank {
  if (level >= 70) return "S";
  if (level >= 50) return "A";
  if (level >= 35) return "B";
  if (level >= 20) return "C";
  if (level >= 10) return "D";
  return "E";
}

export function titleForLevel(level: number): string {
  return RANK_TITLES[rankForLevel(level)];
}

export type LevelProgress = {
  level: number;
  rank: Rank;
  title: string;
  /** XP accumulated inside the current level. */
  xpInto: number;
  /** XP needed to reach the next level from the current one. */
  xpNext: number;
  /** Total XP at which the current level started. */
  xpAtLevelStart: number;
  /** Total XP needed to reach the current level from zero. */
  xpForNextLevel: number;
};

export function levelProgress(totalXp: number): LevelProgress {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let guard = 0;
  while (guard < 10_000) {
    const needed = xpForLevel(level);
    if (remaining < needed) break;
    remaining -= needed;
    level += 1;
    guard += 1;
  }
  return {
    level,
    rank: rankForLevel(level),
    title: titleForLevel(level),
    xpInto: remaining,
    xpNext: xpForLevel(level),
    xpAtLevelStart: Math.max(0, Math.floor(totalXp)) - remaining,
    xpForNextLevel: xpForLevel(level),
  };
}

/** Cumulative XP needed to reach `level` (level 1 starts at 0). */
export function xpToReachLevel(level: number): number {
  let total = 0;
  for (let n = 1; n < Math.max(1, Math.floor(level)); n += 1) total += xpForLevel(n);
  return total;
}

export function rankProgress(level: number): {
  current: Rank;
  next: Rank | null;
  xpToNext: number;
} {
  const current = rankForLevel(level);
  const index = RANKS.indexOf(current);
  const next = index >= 0 && index < RANKS.length - 1 ? RANKS[index + 1] : null;
  const nextMin = next ? RANK_RANGES[next].min : null;
  return {
    current,
    next,
    xpToNext: nextMin ? Math.max(0, xpToReachLevel(nextMin) - xpToReachLevel(level)) : 0,
  };
}
