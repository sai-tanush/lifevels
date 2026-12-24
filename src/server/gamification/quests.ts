import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  exercises,
  questTemplates,
  quests,
  workoutSets,
  workouts,
  xpEvents,
  type Quest,
  type QuestRequirement,
} from "@/server/db/schema";
import { addDays, endOfISOWeek, startOfISOWeek } from "@/lib/dates";
import { isPlausibleSet } from "@/lib/gym-limits";
import { award } from "./award";
import { checkAchievements } from "./achievements";
import { levelProgress, RANKS, type Rank } from "./curve";
import { RANK_SCALE, scaleRequirements } from "@/lib/quest-scale";

export { scaleRequirements };

export const DAILY_REWARD_XP = 150;
export const DAILY_PENALTY_XP = 100;
export const DUNGEON_REWARD_XP = 500;
export const DUNGEON_VOLUME_EXERCISE = "Total Volume";
export const DUNGEON_SESSIONS_EXERCISE = "Sessions";

export const DEFAULT_DAILY_REQUIREMENTS: QuestRequirement[] = [
  { exercise: "Push-ups", target: 20, unit: "reps" },
  { exercise: "Sit-ups", target: 20, unit: "reps" },
  { exercise: "Squats", target: 20, unit: "reps" },
  { exercise: "Running", target: 1, unit: "km" },
];

export const QUEST_UNITS = ["reps", "km", "min", "sec"] as const;

export type QuestProgressRow = {
  index: number;
  requirement: QuestRequirement;
  auto: number;
  manual: number;
  current: number;
  target: number;
  done: boolean;
};

export type QuestView = {
  quest: Quest;
  rows: QuestProgressRow[];
  percent: number;
  complete: boolean;
};

export type DungeonView = QuestView & { weekStart: string; weekEnd: string };

type ExerciseTotals = { reps: number; km: number; sec: number };

async function getGymRankSync(): Promise<Rank> {
  const db = await getDb();
  const row = db
    .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
    .from(xpEvents)
    .where(eq(xpEvents.module, "gym"))
    .get();
  return levelProgress(Number(row?.total ?? 0)).rank;
}

export function rankScaleFor(rank: Rank): number {
  return RANK_SCALE[rank];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

async function getSetTotals(start: string, end: string): Promise<Map<string, ExerciseTotals>> {
  const db = await getDb();
  const rows = await db
    .select({
      name: exercises.name,
      reps: workoutSets.reps,
      weightKg: workoutSets.weightKg,
      distanceKm: workoutSets.distanceKm,
      durationSec: workoutSets.durationSec,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .where(and(gte(workouts.date, start), lte(workouts.date, end)));

  const totals = new Map<string, ExerciseTotals>();
  for (const row of rows) {
    if (!isPlausibleSet(row)) continue;
    const key = row.name.trim().toLowerCase();
    const entry = totals.get(key) ?? { reps: 0, km: 0, sec: 0 };
    entry.reps += row.reps ?? 0;
    entry.km += row.distanceKm ?? 0;
    entry.sec += row.durationSec ?? 0;
    totals.set(key, entry);
  }
  return totals;
}

async function getWeekStats(weekStart: string): Promise<{ volumeKg: number; sessions: number }> {
  const db = await getDb();
  const weekEnd = endOfISOWeek(weekStart);
  const workoutRows = await db
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(gte(workouts.date, weekStart), lte(workouts.date, weekEnd)));
  const setRows = await db
    .select({
      reps: workoutSets.reps,
      weightKg: workoutSets.weightKg,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id))
    .where(and(gte(workouts.date, weekStart), lte(workouts.date, weekEnd)));
  let volumeKg = 0;
  for (const row of setRows) {
    if (!isPlausibleSet(row)) continue;
    volumeKg += (row.reps ?? 0) * (row.weightKg ?? 0);
  }
  return {
    volumeKg: Math.round(volumeKg),
    sessions: workoutRows.length,
  };
}

export async function getWeekVolumeKg(date: string): Promise<number> {
  const stats = await getWeekStats(startOfISOWeek(date));
  return stats.volumeKg;
}

export async function getWeekSummary(date: string): Promise<{ volumeKg: number; sessions: number }> {
  return getWeekStats(startOfISOWeek(date));
}

function manualAt(quest: Quest, index: number): number {
  const value = Number(quest.manualProgress?.[index] ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function makeRow(
  quest: Quest,
  index: number,
  requirement: QuestRequirement,
  autoRaw: number,
): QuestProgressRow {
  const auto = round2(Math.max(0, autoRaw));
  const manual = manualAt(quest, index);
  const target = Math.max(0, requirement.target);
  const current = round2(Math.min(target, auto + manual));
  return {
    index,
    requirement,
    auto,
    manual,
    current,
    target,
    done: target > 0 ? current >= target : true,
  };
}

async function computeDailyRows(quest: Quest): Promise<QuestProgressRow[]> {
  const totals = await getSetTotals(quest.date, quest.date);
  return quest.requirements.map((req, index) => {
    const entry = totals.get(req.exercise.trim().toLowerCase());
    let auto = 0;
    if (entry) {
      if (req.unit === "reps") auto = entry.reps;
      else if (req.unit === "km") auto = entry.km;
      else if (req.unit === "sec") auto = entry.sec;
      else if (req.unit === "min") auto = entry.sec / 60;
    }
    return makeRow(quest, index, req, auto);
  });
}

async function computeDungeonRows(quest: Quest): Promise<QuestProgressRow[]> {
  const stats = await getWeekStats(quest.date);
  return quest.requirements.map((req, index) => {
    let auto = 0;
    if (req.exercise === DUNGEON_VOLUME_EXERCISE) auto = stats.volumeKg;
    else if (req.exercise === DUNGEON_SESSIONS_EXERCISE) auto = stats.sessions;
    return makeRow(quest, index, req, auto);
  });
}

async function computeRowsForQuest(quest: Quest): Promise<QuestProgressRow[]> {
  return quest.kind === "daily" ? computeDailyRows(quest) : computeDungeonRows(quest);
}

async function buildView(quest: Quest): Promise<QuestView> {
  const rows = await computeRowsForQuest(quest);
  const allDone = rows.length > 0 && rows.every((row) => row.done);
  const complete = quest.status === "cleared" || allDone;
  const percent =
    quest.status === "cleared"
      ? 100
      : rows.length === 0
        ? 0
        : Math.round(
            (rows.reduce((sum, row) => {
              if (row.target <= 0) return sum + 1;
              return sum + Math.min(1, row.current / row.target);
            }, 0) /
              rows.length) *
              100,
          );
  return { quest, rows, percent, complete };
}

/** Generate the daily quest for `date` from the active template, scaled by rank. Idempotent. */
export async function generateDailyQuest(date: string): Promise<Quest> {
  const db = await getDb();
  const rank = await getGymRankSync();
  const existing = db
    .select()
    .from(quests)
    .where(and(eq(quests.date, date), eq(quests.kind, "daily")))
    .get();
  if (existing) return existing;

  const template = db
    .select()
    .from(questTemplates)
    .where(and(eq(questTemplates.kind, "daily"), eq(questTemplates.active, true)))
    .orderBy(asc(questTemplates.sortOrder))
    .limit(1)
    .get();

  const baseRequirements =
    template && template.requirements.length > 0
      ? template.requirements
      : DEFAULT_DAILY_REQUIREMENTS;
  const requirements = scaleRequirements(baseRequirements, rank);
  const rewardXp =
    template?.rewardXp && template.rewardXp > 0 ? template.rewardXp : DAILY_REWARD_XP;

  const row = db
    .insert(quests)
    .values({
      date,
      kind: "daily",
      title: template?.title?.trim() || "Daily Quest",
      requirements,
      manualProgress: [],
      status: "active",
      rewardXp,
      penaltyXp: DAILY_PENALTY_XP,
    })
    .returning()
    .get();
  return row;
}

/** Create this week's two dungeons (volume + sessions) if they do not exist yet. */
export async function generateWeeklyDungeons(date: string): Promise<Quest[]> {
  const db = await getDb();
  const rank = await getGymRankSync();
  const weekStart = startOfISOWeek(date);
  const existing = db
    .select()
    .from(quests)
    .where(
      and(eq(quests.date, weekStart), sql`${quests.kind} in ('dungeon', 'weekly')`),
    )
    .all();
  if (existing.length > 0) return existing;

  const rankIndex = Math.max(0, RANKS.indexOf(rank));
  const defs: Array<{ title: string; requirements: QuestRequirement[] }> = [
    {
      title: "Volume Dungeon",
      requirements: [{ exercise: DUNGEON_VOLUME_EXERCISE, target: 15000 + rankIndex * 5000, unit: "kg" }],
    },
    {
      title: "Session Dungeon",
      requirements: [{ exercise: DUNGEON_SESSIONS_EXERCISE, target: 3 + Math.floor(rankIndex / 2), unit: "sessions" }],
    },
  ];

  const created: Quest[] = [];
  for (const def of defs) {
    const row = db
      .insert(quests)
      .values({
        date: weekStart,
        kind: "dungeon",
        title: def.title,
        requirements: def.requirements,
        manualProgress: [],
        status: "active",
        rewardXp: DUNGEON_REWARD_XP,
        penaltyXp: 0,
      })
      .returning()
      .get();
    created.push(row);
  }
  return created;
}

/**
 * Mark any active quest on/for `date` that is now complete as cleared and
 * award its XP (idempotent through `award`). Also checks this week's dungeons.
 */
export async function completeReadyQuests(
  date: string,
  options: { maxXp?: () => Promise<number> } = {},
): Promise<{
  dailyCleared: Quest | null;
  dungeonsCleared: Quest[];
  xpGained: number;
  dailyXp: number;
  dungeonXp: number;
}> {
  const db = await getDb();
  let xpGained = 0;
  let dailyXp = 0;
  let dungeonXp = 0;
  let dailyCleared: Quest | null = null;
  const dungeonsCleared: Quest[] = [];

  const daily = db
    .select()
    .from(quests)
    .where(and(eq(quests.date, date), eq(quests.kind, "daily"), eq(quests.status, "active")))
    .get();
  if (daily) {
    const rows = await computeDailyRows(daily);
    if (rows.length > 0 && rows.every((row) => row.done)) {
      const [updated] = await db
        .update(quests)
        .set({ status: "cleared", clearedAt: new Date(), updatedAt: new Date() })
        .where(eq(quests.id, daily.id))
        .returning();
      const result = await award({
        module: "gym",
        sourceId: daily.id,
        reason: "quest.daily",
        xp: daily.rewardXp || DAILY_REWARD_XP,
        maxXp: options.maxXp ? await options.maxXp() : undefined,
      });
      xpGained += result.xp;
      dailyXp += result.xp;
      dailyCleared = updated;
    }
  }

  const weekStart = startOfISOWeek(date);
  const dungeons = await db
    .select()
    .from(quests)
    .where(
      and(
        eq(quests.date, weekStart),
        eq(quests.status, "active"),
        sql`${quests.kind} in ('dungeon', 'weekly')`,
      ),
    );
  for (const dungeon of dungeons) {
    const rows = await computeDungeonRows(dungeon);
    if (rows.length > 0 && rows.every((row) => row.done)) {
      const [updated] = await db
        .update(quests)
        .set({ status: "cleared", clearedAt: new Date(), updatedAt: new Date() })
        .where(eq(quests.id, dungeon.id))
        .returning();
      const result = await award({
        module: "gym",
        sourceId: dungeon.id,
        reason: "dungeon.clear",
        xp: dungeon.rewardXp || DUNGEON_REWARD_XP,
        maxXp: options.maxXp ? await options.maxXp() : undefined,
      });
      xpGained += result.xp;
      dungeonXp += result.xp;
      dungeonsCleared.push(updated);
    }
  }

  await checkAchievements();

  return { dailyCleared, dungeonsCleared, xpGained, dailyXp, dungeonXp };
}

/**
 * Resolve every still-active quest dated before `date`: completed ones clear,
 * missed daily quests fail (XP debt + streak reset via the gap in cleared days).
 */
export async function resolveQuests(date: string): Promise<{ failed: number; cleared: number }> {
  const db = await getDb();
  let failed = 0;
  let cleared = 0;
  const active = await db
    .select()
    .from(quests)
    .where(and(sql`${quests.date} < ${date}`, eq(quests.status, "active")));

  for (const quest of active) {
    if (quest.kind === "daily") {
      const rows = await computeDailyRows(quest);
      const done = rows.length > 0 && rows.every((row) => row.done);
      if (done) {
        await db
          .update(quests)
          .set({ status: "cleared", clearedAt: new Date(), updatedAt: new Date() })
          .where(eq(quests.id, quest.id));
        await award({
          module: "gym",
          sourceId: quest.id,
          reason: "quest.daily",
          xp: quest.rewardXp || DAILY_REWARD_XP,
        });
        cleared += 1;
      } else {
        await db
          .update(quests)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(quests.id, quest.id));
        await award({
          module: "gym",
          sourceId: quest.id,
          reason: "quest.penalty",
          xp: -(quest.penaltyXp || DAILY_PENALTY_XP),
        });
        failed += 1;
      }
      continue;
    }

    if (endOfISOWeek(quest.date) >= date) continue;
    const rows = await computeDungeonRows(quest);
    const done = rows.length > 0 && rows.every((row) => row.done);
    if (done) {
      await db
        .update(quests)
        .set({ status: "cleared", clearedAt: new Date(), updatedAt: new Date() })
        .where(eq(quests.id, quest.id));
      await award({
        module: "gym",
        sourceId: quest.id,
        reason: "dungeon.clear",
        xp: quest.rewardXp || DUNGEON_REWARD_XP,
      });
      cleared += 1;
    } else {
      await db
        .update(quests)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(quests.id, quest.id));
      failed += 1;
    }
  }
  return { failed, cleared };
}

/** Lazily run the midnight jobs so the System works without cron. */
export async function ensureGymSystem(date: string): Promise<{
  dailyCreated: boolean;
  dungeonsCreated: boolean;
  failed: number;
  cleared: number;
}> {
  const db = await getDb();
  const hadDaily = db
    .select({ id: quests.id })
    .from(quests)
    .where(and(eq(quests.date, date), eq(quests.kind, "daily")))
    .get();
  const weekStart = startOfISOWeek(date);
  const hadDungeon = db
    .select({ id: quests.id })
    .from(quests)
    .where(and(eq(quests.date, weekStart), sql`${quests.kind} in ('dungeon', 'weekly')`))
    .get();
  const resolved = await resolveQuests(date);
  await generateDailyQuest(date);
  await generateWeeklyDungeons(date);
  await completeReadyQuests(date);
  return {
    dailyCreated: !hadDaily,
    dungeonsCreated: !hadDungeon,
    failed: resolved.failed,
    cleared: resolved.cleared,
  };
}

export async function getDailyQuest(date: string): Promise<QuestView | null> {
  const db = await getDb();
  const quest = db
    .select()
    .from(quests)
    .where(and(eq(quests.date, date), eq(quests.kind, "daily")))
    .get();
  if (!quest) return null;
  return buildView(quest);
}

export async function getDungeons(date: string): Promise<DungeonView[]> {
  const db = await getDb();
  const weekStart = startOfISOWeek(date);
  const weekEnd = endOfISOWeek(date);
  const rows = await db
    .select()
    .from(quests)
    .where(and(eq(quests.date, weekStart), sql`${quests.kind} in ('dungeon', 'weekly')`))
    .orderBy(asc(quests.createdAt));
  const views: DungeonView[] = [];
  for (const quest of rows) {
    const view = await buildView(quest);
    views.push({ ...view, weekStart, weekEnd });
  }
  return views;
}

export async function incrementQuestRequirement(
  questId: string,
  index: number,
  amount: number,
): Promise<{
  ok: boolean;
  error?: string;
  view: QuestView | null;
  cleared: boolean;
  xpGained: number;
}> {
  const db = await getDb();
  const quest = db.select().from(quests).where(eq(quests.id, questId)).get();
  if (!quest) {
    return { ok: false, error: "Quest not found.", view: null, cleared: false, xpGained: 0 };
  }
  if (quest.status !== "active") {
    return { ok: false, error: "Quest is already resolved.", view: await buildView(quest), cleared: false, xpGained: 0 };
  }
  if (index < 0 || index >= quest.requirements.length) {
    return { ok: false, error: "Invalid requirement.", view: await buildView(quest), cleared: false, xpGained: 0 };
  }
  const rows = await computeRowsForQuest(quest);
  const row = rows[index];
  const remaining = Math.max(0, row.target - row.auto - row.manual);
  const increment = Math.min(Math.max(0, amount), remaining);
  if (increment > 0) {
    const next = quest.requirements.map((_, i) => manualAt(quest, i));
    next[index] = (next[index] ?? 0) + increment;
    await db
      .update(quests)
      .set({ manualProgress: next, updatedAt: new Date() })
      .where(eq(quests.id, questId));
  }
  const completion = await completeReadyQuests(quest.date);
  const fresh = db.select().from(quests).where(eq(quests.id, questId)).get() ?? quest;
  return {
    ok: true,
    view: await buildView(fresh),
    cleared: completion.dailyCleared?.id === questId,
    xpGained: completion.xpGained,
  };
}

export type DailyTemplate = {
  id: string | null;
  title: string;
  requirements: QuestRequirement[];
  rewardXp: number;
};

export async function getDailyTemplate(): Promise<DailyTemplate> {
  const db = await getDb();
  const row = db
    .select()
    .from(questTemplates)
    .where(and(eq(questTemplates.kind, "daily"), eq(questTemplates.active, true)))
    .orderBy(asc(questTemplates.sortOrder))
    .limit(1)
    .get();
  if (!row) {
    return {
      id: null,
      title: "Daily Quest",
      requirements: DEFAULT_DAILY_REQUIREMENTS,
      rewardXp: DAILY_REWARD_XP,
    };
  }
  return {
    id: row.id,
    title: row.title,
    requirements: row.requirements.length > 0 ? row.requirements : DEFAULT_DAILY_REQUIREMENTS,
    rewardXp: row.rewardXp || DAILY_REWARD_XP,
  };
}

export async function updateDailyTemplate(input: {
  title: string;
  requirements: QuestRequirement[];
}): Promise<void> {
  const db = await getDb();
  const title = input.title.trim().slice(0, 60) || "Daily Quest";
  const requirements = input.requirements
    .map((req) => ({
      exercise: String(req.exercise ?? "").trim().slice(0, 60),
      target: Math.max(0.5, Math.round(Number(req.target) * 100) / 100),
      unit: String(req.unit ?? "reps").trim().slice(0, 12) || "reps",
    }))
    .filter((req) => req.exercise.length > 0);
  const safe = requirements.length > 0 ? requirements : DEFAULT_DAILY_REQUIREMENTS;

  const existing = db
    .select()
    .from(questTemplates)
    .where(and(eq(questTemplates.kind, "daily"), eq(questTemplates.active, true)))
    .orderBy(asc(questTemplates.sortOrder))
    .limit(1)
    .get();

  if (existing) {
    await db
      .update(questTemplates)
      .set({ title, requirements: safe, updatedAt: new Date() })
      .where(eq(questTemplates.id, existing.id));
  } else {
    await db.insert(questTemplates).values({
      kind: "daily",
      title,
      requirements: safe,
      rewardXp: DAILY_REWARD_XP,
      active: true,
      sortOrder: 1,
    });
  }
}

export async function getPenaltyState(date: string): Promise<{
  active: boolean;
  failedQuests: Quest[];
  debt: number;
  yesterday: string;
}> {
  const db = await getDb();
  const yesterday = addDays(date, -1);
  const failed = await db
    .select()
    .from(quests)
    .where(and(eq(quests.date, yesterday), eq(quests.kind, "daily"), eq(quests.status, "failed")));
  const [debtRow] = await db
    .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
    .from(xpEvents)
    .where(and(eq(xpEvents.module, "gym"), sql`${xpEvents.xp} < 0`));
  return {
    active: failed.length > 0,
    failedQuests: failed,
    debt: Math.abs(Number(debtRow?.total ?? 0)),
    yesterday,
  };
}
