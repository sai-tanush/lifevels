import { count, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { achievements, personalRecords, quests, workoutSets, workouts } from "@/server/db/schema";
import { todayISO } from "@/lib/dates";
import { isPlausibleSet } from "@/lib/gym-limits";
import { getAppSettings } from "@/server/settings";
import { levelProgress, RANKS, RANK_TITLES } from "./curve";
import { getGymStreak } from "./streakData";
import { getTotalXp } from "./player";
import { getHunterTitle } from "./hunterSettings";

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
  /** Short requirement-category hint shown while the achievement is locked. */
  hint: string;
  check: (snapshot: AchievementSnapshot) => boolean;
};

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    key: "first-blood",
    name: "First Blood",
    description: "Finish your first workout.",
    icon: "sword",
    title: "First Blood",
    hint: "Workout milestone",
    check: (s) => s.workoutCount >= 1,
  },
  {
    key: "iron-will",
    name: "Iron Will",
    description: "Hold a 30-day quest streak.",
    icon: "flame",
    title: "Iron Will",
    hint: "Streak milestone",
    check: (s) => s.bestStreak >= 30,
  },
  {
    key: "century",
    name: "Century",
    description: "Complete 100 workouts.",
    icon: "dumbbell",
    title: "Centurion",
    hint: "Workout milestone",
    check: (s) => s.workoutCount >= 100,
  },
  {
    key: "record-breaker",
    name: "Record Breaker",
    description: "Set 10 personal records.",
    icon: "trophy",
    hint: "Personal records",
    check: (s) => s.prCount >= 10,
  },
  {
    key: "chain-seven",
    name: "Chain of Seven",
    description: "Clear Daily Quests 7 days in a row.",
    icon: "zap",
    hint: "Streak milestone",
    check: (s) => s.bestStreak >= 7,
  },
  {
    key: "dungeon-delver",
    name: "Dungeon Delver",
    description: "Clear 10 weekly dungeons.",
    icon: "shield",
    hint: "Dungeon milestone",
    check: (s) => s.dungeonsCleared >= 10,
  },
  {
    key: "iron-mountain",
    name: "Iron Mountain",
    description: "Lift 100,000 kg in total volume.",
    icon: "mountain",
    hint: "Volume milestone",
    check: (s) => s.totalVolumeKg >= 100_000,
  },
  {
    key: "questmaster",
    name: "Questmaster",
    description: "Clear 50 Daily Quests.",
    icon: "scroll",
    hint: "Quest milestone",
    check: (s) => s.clearedQuests >= 50,
  },
  {
    key: "rank-d",
    name: "Awakened",
    description: "Reach level 10 and attain D rank.",
    icon: "medal",
    title: "Awakened",
    hint: "Rank milestone",
    check: (s) => s.level >= 10,
  },
  {
    key: "rank-c",
    name: "Ranger",
    description: "Reach level 20 and attain C rank.",
    icon: "target",
    title: "Ranger",
    hint: "Rank milestone",
    check: (s) => s.level >= 20,
  },
  {
    key: "rank-b",
    name: "Vanguard",
    description: "Reach level 35 and attain B rank.",
    icon: "gem",
    title: "Vanguard",
    hint: "Rank milestone",
    check: (s) => s.level >= 35,
  },
  {
    key: "rank-a",
    name: "Duskblade",
    description: "Reach level 50 and attain A rank.",
    icon: "star",
    title: "Duskblade",
    hint: "Rank milestone",
    check: (s) => s.level >= 50,
  },
  {
    key: "rank-s",
    name: "Ascendant",
    description: "Reach level 70 and attain S rank.",
    icon: "crown",
    title: "Ascendant",
    hint: "Rank milestone",
    check: (s) => s.level >= 70,
  },
];

export async function getAchievementSnapshot(date?: string): Promise<AchievementSnapshot> {
  const db = await getDb();
  const today = date ?? todayISO((await getAppSettings()).timezone);

  const [workoutRow] = await db
    .select({ value: count() })
    .from(workouts)
    .where(sql`${workouts.durationMin} is not null`);
  const [prRow] = await db.select({ value: count() }).from(personalRecords);
  const [clearedRow] = await db
    .select({ value: count() })
    .from(quests)
    .where(sql`${quests.kind} = 'daily' AND ${quests.status} = 'cleared'`);
  const [dungeonRow] = await db
    .select({ value: count() })
    .from(quests)
    .where(sql`${quests.kind} <> 'daily' AND ${quests.status} = 'cleared'`);
  const volumeRows = await db
    .select({ reps: workoutSets.reps, weightKg: workoutSets.weightKg })
    .from(workoutSets);
  let totalVolumeKg = 0;
  for (const row of volumeRows) {
    if (!isPlausibleSet(row)) continue;
    totalVolumeKg += (row.reps ?? 0) * (row.weightKg ?? 0);
  }
  const streak = await getGymStreak(today);
  const totalXp = await getTotalXp("gym");

  return {
    workoutCount: Number(workoutRow?.value ?? 0),
    prCount: Number(prRow?.value ?? 0),
    currentStreak: streak.current,
    bestStreak: streak.best,
    clearedQuests: Number(clearedRow?.value ?? 0),
    dungeonsCleared: Number(dungeonRow?.value ?? 0),
    totalVolumeKg: Math.round(totalVolumeKg),
    level: levelProgress(totalXp).level,
  };
}

/** Unlock any achievements whose conditions are now met. Returns the new ones. */
export async function checkAchievements(): Promise<AchievementDef[]> {
  const db = await getDb();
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
  const db = await getDb();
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

export type HunterTitleOption = {
  title: string;
  source: string;
  unlockedAt: string | null;
};

/**
 * Titles the Hunter can choose from: every rank title at or below the current
 * rank, plus titles earned from unlocked achievements. The active title falls
 * back to the current rank title when nothing valid is selected.
 */
export async function getHunterTitles(): Promise<{
  options: HunterTitleOption[];
  active: string;
  defaultTitle: string;
}> {
  const totalXp = await getTotalXp("gym");
  const info = levelProgress(totalXp);
  const rankIndex = RANKS.indexOf(info.rank);
  const options: HunterTitleOption[] = RANKS.slice(0, rankIndex + 1).map((rank) => ({
    title: RANK_TITLES[rank],
    source: `Rank ${rank}`,
    unlockedAt: null,
  }));

  const achievementRows = await getAchievements();
  for (const { def, unlockedAt } of achievementRows) {
    if (!def.title || !unlockedAt) continue;
    if (options.some((option) => option.title === def.title)) continue;
    options.push({ title: def.title, source: def.name, unlockedAt });
  }

  const stored = (await getHunterTitle()) ?? "";
  const active = stored && options.some((option) => option.title === stored) ? stored : info.title;

  return { options, active, defaultTitle: info.title };
}
