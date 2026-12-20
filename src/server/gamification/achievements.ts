import { count, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { achievements, personalRecords, quests, workoutSets, workouts } from "@/server/db/schema";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { levelProgress } from "./curve";
import { getGymStreak } from "./streakData";
import { getTotalXp } from "./player";

export type AchievementSnapshot = {
  workoutCount: number;
  prCount: number;
  currentStreak: number;
  bestStreak: number;
  clearedQuests: number;
  dungeonsCleared: number;
  totalVolumeKg: number;
  level: number;
};

export type AchievementDef = {
  key: string;
  name: string;
  description: string;
  icon: string;
  /** Optional title shown in the Titles collection once unlocked. */
  title?: string;
  check: (snapshot: AchievementSnapshot) => boolean;
};

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    key: "first-blood",
    name: "First Blood",
    description: "Finish your first workout.",
    icon: "sword",
    title: "First Blood",
    check: (s) => s.workoutCount >= 1,
  },
  {
    key: "iron-will",
    name: "Iron Will",
    description: "Hold a 30-day quest streak.",
    icon: "flame",
    title: "Iron Will",
    check: (s) => s.bestStreak >= 30,
  },
  {
    key: "century",
    name: "Century",
    description: "Complete 100 workouts.",
    icon: "dumbbell",
    title: "Centurion",
    check: (s) => s.workoutCount >= 100,
  },
  {
    key: "record-breaker",
    name: "Record Breaker",
    description: "Set 10 personal records.",
    icon: "trophy",
    check: (s) => s.prCount >= 10,
  },
  {
    key: "chain-seven",
    name: "Chain of Seven",
    description: "Clear daily quests 7 days in a row.",
    icon: "zap",
    check: (s) => s.bestStreak >= 7,
  },
  {
    key: "dungeon-delver",
    name: "Dungeon Delver",
    description: "Clear 10 weekly dungeons.",
    icon: "shield",
    check: (s) => s.dungeonsCleared >= 10,
  },
  {
    key: "iron-mountain",
    name: "Iron Mountain",
    description: "Lift 100,000 kg in total volume.",
    icon: "mountain",
    check: (s) => s.totalVolumeKg >= 100_000,
  },
  {
    key: "questmaster",
    name: "Questmaster",
    description: "Clear 50 daily quests.",
    icon: "scroll",
    check: (s) => s.clearedQuests >= 50,
  },
  {
    key: "rank-d",
    name: "Awakened",
    description: "Reach level 10 and attain D rank.",
    icon: "medal",
    title: "Awakened",
    check: (s) => s.level >= 10,
  },
  {
    key: "rank-c",
    name: "Ranger",
    description: "Reach level 20 and attain C rank.",
    icon: "target",
    title: "Ranger",
    check: (s) => s.level >= 20,
  },
  {
    key: "rank-b",
    name: "Vanguard",
    description: "Reach level 35 and attain B rank.",
    icon: "gem",
    title: "Vanguard",
    check: (s) => s.level >= 35,
  },
  {
    key: "rank-a",
    name: "Champion",
    description: "Reach level 50 and attain A rank.",
    icon: "star",
    title: "Champion",
    check: (s) => s.level >= 50,
  },
  {
    key: "rank-s",
    name: "Ascendant",
    description: "Reach level 70 and attain S rank.",
    icon: "crown",
    title: "Ascendant",
    check: (s) => s.level >= 70,
  },
];

export async function getAchievementSnapshot(date?: string): Promise<AchievementSnapshot> {
  const today = date ?? todayISO((await getAppSettings()).timezone);

  const [workoutRow] = await db.select({ value: count() }).from(workouts);
  const [prRow] = await db.select({ value: count() }).from(personalRecords);
  const [clearedRow] = await db
    .select({ value: count() })
    .from(quests)
    .where(sql`${quests.kind} = 'daily' AND ${quests.status} = 'cleared'`);
  const [dungeonRow] = await db
    .select({ value: count() })
    .from(quests)
    .where(sql`${quests.kind} <> 'daily' AND ${quests.status} = 'cleared'`);
  const [volumeRow] = await db
    .select({
      value: sql<number>`coalesce(sum(${workoutSets.reps} * ${workoutSets.weightKg}), 0)`,
    })
    .from(workoutSets);
  const streak = await getGymStreak(today);
  const totalXp = await getTotalXp("gym");

  return {
    workoutCount: Number(workoutRow?.value ?? 0),
    prCount: Number(prRow?.value ?? 0),
    currentStreak: streak.current,
    bestStreak: streak.best,
    clearedQuests: Number(clearedRow?.value ?? 0),
    dungeonsCleared: Number(dungeonRow?.value ?? 0),
    totalVolumeKg: Math.round(Number(volumeRow?.value ?? 0)),
    level: levelProgress(totalXp).level,
  };
}

/** Unlock any achievements whose conditions are now met. Returns the new ones. */
export async function checkAchievements(): Promise<AchievementDef[]> {
  const snapshot = await getAchievementSnapshot();
  const rows = await db.select({ key: achievements.key }).from(achievements);
  const unlocked = new Set(rows.map((row) => row.key));
  const newlyUnlocked: AchievementDef[] = [];

  for (const def of ACHIEVEMENTS) {
    if (unlocked.has(def.key)) continue;
    if (!def.check(snapshot)) continue;
    await db
      .insert(achievements)
      .values({ key: def.key, unlockedAt: new Date() })
      .onConflictDoNothing();
    newlyUnlocked.push(def);
  }
  return newlyUnlocked;
}

export type AchievementState = {
  def: AchievementDef;
  unlockedAt: string | null;
};

export async function getAchievements(): Promise<AchievementState[]> {
  const rows = await db
    .select({ key: achievements.key, unlockedAt: achievements.unlockedAt })
    .from(achievements)
    .where(sql`${achievements.unlockedAt} is not null`);
  const map = new Map(rows.map((row) => [row.key, row.unlockedAt]));
  return ACHIEVEMENTS.map((def) => {
    const unlockedAt = map.get(def.key) ?? null;
    return {
      def,
      unlockedAt: unlockedAt ? unlockedAt.toISOString() : null,
    };
  });
}
