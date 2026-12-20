/** XP required to advance from `level` to `level + 1`: 100 × level^1.5 (PLAN.md §5). */
export function xpToNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return Math.round(100 * Math.pow(safeLevel, 1.5));
}

export type LevelInfo = {
  level: number;
  rank: Rank;
  /** XP accumulated inside the current level. */
  currentLevelXp: number;
  /** XP needed to reach the next level from the current one. */
  xpForNext: number;
  /** Total XP at which the current level started. */
  totalXpAtLevelStart: number;
};

export type Rank = "E" | "D" | "C" | "B" | "A" | "S";

export function rankForLevel(level: number): Rank {
  if (level >= 70) return "S";
  if (level >= 50) return "A";
  if (level >= 35) return "B";
  if (level >= 20) return "C";
  if (level >= 10) return "D";
  return "E";
}

export function levelFromXp(totalXp: number): LevelInfo {
  let xp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let guard = 0;
  while (guard < 10_000) {
    const needed = xpToNextLevel(level);
    if (xp < needed) break;
    xp -= needed;
    level += 1;
    guard += 1;
  }
  const xpForNext = xpToNextLevel(level);
  const consumed = Math.max(0, Math.floor(totalXp)) - xp;
  return {
    level,
    rank: rankForLevel(level),
    currentLevelXp: xp,
    xpForNext,
    totalXpAtLevelStart: consumed,
  };
}
