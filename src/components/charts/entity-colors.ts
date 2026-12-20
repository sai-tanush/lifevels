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
