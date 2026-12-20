import { areaColorVar } from "@/lib/area-colors";

/**
 * Single source of truth for chart colors. The same entity keeps the same color
 * on every tab: gym is always purple, mood pink, income green, expense orange.
 */
export const entityColors = {
  accent: "var(--accent)",
  tasks: "var(--accent)",
  wins: "var(--area-yellow)",
  gym: "var(--area-purple)",
  sessions: "var(--area-purple)",
  xp: "var(--area-purple)",
  level: "var(--accent)",
  study: "var(--area-purple)",
  learning: "var(--area-purple)",
  mood: "var(--area-pink)",
  energy: "var(--area-orange)",
  sleep: "var(--area-blue)",
  weight: "var(--accent)",
  movingAvg: "var(--area-gray)",
  bodyFat: "var(--area-orange)",
  waist: "var(--area-blue)",
  chest: "var(--area-green)",
  arm: "var(--area-purple)",
  body: "var(--area-green)",
  income: "var(--area-green)",
  expense: "var(--area-orange)",
  netSaved: "var(--area-blue)",
  savings: "var(--area-green)",
  savingsRate: "var(--accent)",
  netWorth: "var(--accent)",
  hobbies: "var(--area-yellow)",
  badminton: "var(--area-yellow)",
  activity: "var(--accent)",
  quests: "var(--area-green)",
  neutral: "var(--area-gray)",
} as const;

/** Fixed order for multi-series charts: accent first, then Notion area colors. */
export const seriesPalette = [
  "var(--accent)",
  "var(--area-green)",
  "var(--area-orange)",
  "var(--area-purple)",
  "var(--area-blue)",
  "var(--area-pink)",
] as const;

export const MUSCLE_LABELS: Record<string, string> = {
  chest: "Chest",
  back: "Back",
  legs: "Legs",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
  cardio: "Cardio",
  full_body: "Full body",
  mobility: "Mobility",
};

export const muscleColors: Record<string, string> = {
  chest: "var(--accent)",
  back: "var(--area-blue)",
  legs: "var(--area-orange)",
  shoulders: "var(--area-purple)",
  arms: "var(--area-pink)",
  core: "var(--area-green)",
  cardio: "var(--area-yellow)",
  full_body: "var(--area-red)",
  mobility: "var(--area-brown)",
};

export function muscleColor(group: string): string {
  return muscleColors[group] ?? "var(--area-gray)";
}

export function trackerColor(areaColor: string | null | undefined, index: number): string {
  if (areaColor) return areaColorVar(areaColor);
  return seriesPalette[index % seriesPalette.length];
}
