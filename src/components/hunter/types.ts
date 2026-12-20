import type { QuestRequirement } from "@/server/db/schema";
import type { Rank } from "@/lib/xp";

export const STAT_KEYS = ["STR", "AGI", "VIT", "END"] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export type HunterQuest = {
  id: string;
  date: string;
  kind: "daily" | "dungeon" | "weekly";
  title: string;
  requirements: QuestRequirement[];
  status: "active" | "cleared" | "failed";
  rewardXp: number;
  penaltyXp: number;
  clearedAt: string | null;
};

export type QuestProgressRowClient = {
  index: number;
  requirement: QuestRequirement;
  auto: number;
  manual: number;
  current: number;
  target: number;
  done: boolean;
};

export type QuestViewClient = {
  quest: HunterQuest;
  rows: QuestProgressRowClient[];
  percent: number;
  complete: boolean;
};

export type DungeonViewClient = QuestViewClient & {
  weekStart: string;
  weekEnd: string;
};

export type DailyTemplateClient = {
  id: string | null;
  title: string;
  requirements: QuestRequirement[];
  rewardXp: number;
};

export type WorkoutClient = {
  id: string;
  date: string;
  type: string;
  durationMin: number | null;
  notes: string | null;
  xpAwarded: number;
  createdAt: string;
};

export type SetRowClient = {
  id: string;
  setNo: number;
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
  distanceKm: number | null;
  exerciseId: string | null;
  exerciseName: string;
  muscleGroup: string | null;
  stat: StatKey | null;
};

export type PlayerSummary = {
  level: number;
  rank: Rank;
  title: string;
  xpInto: number;
  xpNext: number;
  xpTotal: number;
  availableStatPoints: number;
};
