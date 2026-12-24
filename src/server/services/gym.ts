import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  exercises,
  personalRecords,
  quests,
  workoutSets,
  workouts,
  xpEvents,
  WORKOUT_TYPES,
  type Exercise,
  type GymStat,
  type MuscleGroup,
  type Workout,
} from "@/server/db/schema";
import { addDays, endOfISOWeek, formatInTimeZone, startOfISOWeek, todayISO } from "@/lib/dates";
import {
  GYM_SESSION_XP_CAP,
  IMPLAUSIBLE_SET_NOTE,
  estimateOneRm,
  isPlausibleSet,
  validateGymSetValues,
} from "@/lib/gym-limits";
import { getAppSettings } from "@/server/settings";
import {
  award,
  checkAchievements,
  completeReadyQuests,
  ensureGymSystem,
  getAchievements,
  getDailyQuest,
  getDungeons,
  getGymStreak,
  getHunterName,
  getPenaltyState,
  getPlayer,
  getStatBreakdown,
  getStatPointBudget,
  getWeekSummary,
  RANKS,
  RANK_TITLES,
  derivedStatFromLoad,
  levelProgress,
  setLoad,
  xpForWorkout,
  type AchievementState,
  type DungeonView,
  type Player,
  type QuestView,
  type Rank,
  type StatBreakdown,
  type StatMap,
  type StreakInfo,
} from "@/server/gamification";
import { computeWeekStreak } from "@/server/gamification/streak";
import { getClearedQuestDates } from "@/server/gamification/streakData";
import { getHunterTitle } from "@/server/gamification/hunterSettings";

export type WorkoutType = (typeof WORKOUT_TYPES)[number];

export const WORKOUT_TEMPLATES: Array<{
  key: string;
  name: string;
  type: WorkoutType;
  exercises: string[];
}> = [
  {
    key: "push",
    name: "Push",
    type: "strength",
    exercises: ["Push-ups", "Bench Press", "Overhead Press", "Lateral Raise"],
  },
  {
    key: "pull",
    name: "Pull",
    type: "strength",
    exercises: ["Deadlift", "Pull-ups", "Bent-over Row", "Bicep Curls"],
  },
  {
    key: "legs",
    name: "Legs",
    type: "strength",
    exercises: ["Barbell Squat", "Romanian Deadlift", "Leg Press", "Calf Raises"],
  },
  {
    key: "full",
    name: "Full body",
    type: "mixed",
    exercises: ["Burpees", "Push-ups", "Squats", "Plank"],
  },
];

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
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

export type SetRow = {
  id: string;
  setNo: number;
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
  distanceKm: number | null;
  exerciseId: string | null;
  exerciseName: string;
  muscleGroup: MuscleGroup | null;
  stat: GymStat | null;
};

export type ActiveWorkout = {
  workout: Workout;
  sets: SetRow[];
};

export type PrHit = { metric: string; value: number; previous: number | null };

export type RecentWorkout = {
  id: string;
  date: string;
  type: WorkoutType;
  durationMin: number | null;
  xpAwarded: number;
  volumeKg: number;
  setCount: number;
  notes: string | null;
};

function sanitizeDuration(value: number | null | undefined, fallback: number): number {
  const raw = Number(value);
  if (!Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.min(600, Math.max(1, Math.round(raw)));
}

export async function listExercises(): Promise<Exercise[]> {
  const db = await getDb();
  return db.select().from(exercises).orderBy(asc(exercises.muscleGroup), asc(exercises.name));
}

export async function getWorkoutSets(workoutId: string): Promise<SetRow[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: workoutSets.id,
      setNo: workoutSets.setNo,
      reps: workoutSets.reps,
      weightKg: workoutSets.weightKg,
      durationSec: workoutSets.durationSec,
      distanceKm: workoutSets.distanceKm,
      exerciseId: workoutSets.exerciseId,
      exerciseName: exercises.name,
      muscleGroup: exercises.muscleGroup,
      stat: exercises.stat,
    })
    .from(workoutSets)
    .leftJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .where(eq(workoutSets.workoutId, workoutId))
    .orderBy(asc(workoutSets.setNo), asc(workoutSets.createdAt));
  return rows.map((row) => ({
    ...row,
    exerciseName: row.exerciseName ?? "Unknown exercise",
  }));
}

export async function getActiveWorkout(date?: string): Promise<ActiveWorkout | null> {
  const db = await getDb();
  const today = date ?? todayISO((await getAppSettings()).timezone);
  const workout = db
    .select()
    .from(workouts)
    .where(and(eq(workouts.date, today), isNull(workouts.durationMin)))
    .orderBy(desc(workouts.createdAt))
    .limit(1)
    .get();
  if (!workout) return null;
  return { workout, sets: await getWorkoutSets(workout.id) };
}

export async function startWorkout(input: {
  type?: WorkoutType;
  notes?: string;
}): Promise<Workout> {
  const db = await getDb();
  const type: WorkoutType = WORKOUT_TYPES.includes(input.type as WorkoutType)
    ? (input.type as WorkoutType)
    : "strength";
  const today = todayISO((await getAppSettings()).timezone);
  const latestXp = db
    .select({ value: sql<number>`coalesce(max(${xpEvents.ts}), 0)` })
    .from(xpEvents)
    .get();
  const latestWorkout = db
    .select({ value: sql<number>`coalesce(max(${workouts.createdAt}), 0)` })
    .from(workouts)
    .get();
  const createdAt = new Date(
    Math.max(
      Date.now(),
      Number(latestXp?.value ?? 0) + 1,
      Number(latestWorkout?.value ?? 0) + 1,
    ),
  );
  const [row] = await db
    .insert(workouts)
    .values({
      date: today,
      type,
      notes: input.notes?.trim().slice(0, 240) || null,
      createdAt,
    })
    .returning();
  return row;
}

async function upsertPr(
  exerciseId: string,
  metric: string,
  value: number,
  date: string,
): Promise<PrHit | null> {
  const db = await getDb();
  if (!Number.isFinite(value) || value <= 0) return null;
  const existing = db
    .select()
    .from(personalRecords)
    .where(and(eq(personalRecords.exerciseId, exerciseId), eq(personalRecords.metric, metric)))
    .get();
  if (existing && value <= existing.value) return null;
  if (existing) {
    await db
      .update(personalRecords)
      .set({ value, date, updatedAt: new Date() })
      .where(eq(personalRecords.id, existing.id));
  } else {
    await db.insert(personalRecords).values({ exerciseId, metric, value, date });
  }
  return { metric, value, previous: existing?.value ?? null };
}

async function remainingSessionXp(workoutCreatedAt: Date): Promise<number> {
  const db = await getDb();
  const row = db
    .select({
      total: sql<number>`coalesce(sum(case when ${xpEvents.xp} > 0 then ${xpEvents.xp} else 0 end), 0)`,
    })
    .from(xpEvents)
    .where(and(eq(xpEvents.module, "gym"), gte(xpEvents.ts, workoutCreatedAt)))
    .get();
  const spent = Number(row?.total ?? 0);
  return Math.max(0, GYM_SESSION_XP_CAP - spent);
}

export async function addWorkoutSet(input: {
  workoutId: string;
  exerciseId: string;
  reps?: number | null;
  weightKg?: number | null;
  durationSec?: number | null;
  distanceKm?: number | null;
}): Promise<{
  setId: string;
  setNo: number;
  prs: PrHit[];
  xpGained: number;
  questCleared: boolean;
  dungeonsCleared: string[];
  countsForXp: boolean;
  note: string | null;
}> {
  const db = await getDb();
  const workout = db.select().from(workouts).where(eq(workouts.id, input.workoutId)).get();
  if (!workout) throw new Error("Workout not found.");
  if (workout.durationMin != null) throw new Error("Workout is already finished.");
  const exercise = db.select().from(exercises).where(eq(exercises.id, input.exerciseId)).get();
  if (!exercise) throw new Error("Exercise not found.");

  const limitError = validateGymSetValues(input);
  if (limitError) throw new Error(limitError);

  const reps =
    input.reps != null && Number.isFinite(input.reps) ? Math.max(0, Math.round(input.reps)) : null;
  const weightKg =
    input.weightKg != null && Number.isFinite(input.weightKg)
      ? Math.max(0, Math.round(input.weightKg * 100) / 100)
      : null;
  const durationSec =
    input.durationSec != null && Number.isFinite(input.durationSec)
      ? Math.max(0, Math.round(input.durationSec))
      : null;
  const distanceKm =
    input.distanceKm != null && Number.isFinite(input.distanceKm)
      ? Math.max(0, Math.round(input.distanceKm * 100) / 100)
      : null;

  if (!reps && !weightKg && !durationSec && !distanceKm) {
    throw new Error("Add reps, weight, distance or duration.");
  }

  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${workoutSets.setNo}), 0)` })
    .from(workoutSets)
    .where(eq(workoutSets.workoutId, workout.id));
  const setNo = Number(maxRow?.max ?? 0) + 1;

  const [set] = await db
    .insert(workoutSets)
    .values({
      workoutId: workout.id,
      exerciseId: exercise.id,
      setNo,
      reps,
      weightKg,
      durationSec,
      distanceKm,
    })
    .returning();

  const countsForXp = isPlausibleSet({ reps, weightKg });
  const prs: PrHit[] = [];
  let xpGained = 0;
  let questCleared = false;
  const dungeonsCleared: string[] = [];

  if (countsForXp) {
    const candidates: Array<{ metric: string; value: number }> = [];
    if (reps && reps > 0) candidates.push({ metric: "reps", value: reps });
    if (weightKg && weightKg > 0) {
      candidates.push({ metric: "weight", value: weightKg });
      if (reps && reps > 0) {
        candidates.push({ metric: "one_rm", value: estimateOneRm(weightKg, reps) });
      }
    }
    if (distanceKm && distanceKm > 0) candidates.push({ metric: "distance", value: distanceKm });

    for (const candidate of candidates) {
      const hit = await upsertPr(exercise.id, candidate.metric, candidate.value, workout.date);
      if (!hit) continue;
      prs.push(hit);
      const result = await award({
        module: "gym",
        sourceId: `${exercise.id}:${candidate.metric}:${workout.date}`,
        reason: "pr.new",
        stat: exercise.stat,
        maxXp: await remainingSessionXp(workout.createdAt),
      });
      if (result.created) xpGained += result.xp;
    }

    const completion = await completeReadyQuests(workout.date, {
      maxXp: () => remainingSessionXp(workout.createdAt),
    });
    xpGained += completion.xpGained;
    questCleared = completion.dailyCleared != null;
    dungeonsCleared.push(...completion.dungeonsCleared.map((dungeon) => dungeon.title));
    await checkAchievements();
  }

  return {
    setId: set.id,
    setNo,
    prs,
    xpGained,
    questCleared,
    dungeonsCleared,
    countsForXp,
    note: countsForXp ? null : IMPLAUSIBLE_SET_NOTE,
  };
}

export async function removeWorkoutSet(setId: string): Promise<void> {
  const db = await getDb();
  await db.delete(workoutSets).where(eq(workoutSets.id, setId));
}

export type WorkoutSummary = {
  workoutId: string;
  date: string;
  durationMin: number;
  volumeKg: number;
  setCount: number;
  xpTotal: number;
  workoutXp: number;
  questXp: number;
  dungeonXp: number;
  prXp: number;
  prs: Array<{ exercise: string; metric: string; value: number }>;
  levelBefore: number;
  levelAfter: number;
  rankBefore: Rank;
  rankAfter: Rank;
  statGains: StatMap;
  statsAfter: StatMap;
  achievements: Array<{ key: string; name: string; description: string }>;
  questCleared: boolean;
  dungeonsCleared: string[];
};

export async function finishWorkout(input: {
  workoutId: string;
  durationMin?: number | null;
}): Promise<WorkoutSummary> {
  const db = await getDb();
  const workout = db.select().from(workouts).where(eq(workouts.id, input.workoutId)).get();
  if (!workout) throw new Error("Workout not found.");
  if (workout.durationMin != null) throw new Error("Workout is already finished.");

  const rows = await getWorkoutSets(workout.id);
  const elapsedFallback = Math.max(
    1,
    Math.round((Date.now() - workout.createdAt.getTime()) / 60_000),
  );
  const durationMin = sanitizeDuration(input.durationMin, elapsedFallback);

  let volumeKg = 0;
  const loadByStat: Record<GymStat, number> = { STR: 0, AGI: 0, VIT: 0, END: 0 };
  let plausibleSetCount = 0;
  for (const row of rows) {
    if (!isPlausibleSet(row)) continue;
    plausibleSetCount += 1;
    const weighted = (row.reps ?? 0) * (row.weightKg ?? 0);
    volumeKg += weighted;
    const stat = row.stat ?? "END";
    loadByStat[stat] += setLoad(row);
  }
  volumeKg = Math.round(volumeKg);

  const dominantStat = (Object.keys(loadByStat) as GymStat[]).reduce<GymStat>(
    (best, stat) => (loadByStat[stat] > loadByStat[best] ? stat : best),
    plausibleSetCount > 0 ? "STR" : "END",
  );
  const onlyImplausibleSets = rows.length > 0 && plausibleSetCount === 0;

  await db
    .update(workouts)
    .set({ durationMin, updatedAt: new Date() })
    .where(eq(workouts.id, workout.id));

  const baseXp = onlyImplausibleSets ? 0 : xpForWorkout(durationMin, volumeKg);
  const workoutAward = await award({
    module: "gym",
    sourceId: workout.id,
    reason: "workout.finish",
    xp: baseXp,
    stat: plausibleSetCount > 0 ? dominantStat : undefined,
    maxXp: await remainingSessionXp(workout.createdAt),
  });
  await db
    .update(workouts)
    .set({ xpAwarded: workoutAward.xp, updatedAt: new Date() })
    .where(eq(workouts.id, workout.id));

  await completeReadyQuests(workout.date, {
    maxXp: () => remainingSessionXp(workout.createdAt),
  });
  const newAchievements = await checkAchievements();

  const afterPlayer = await getPlayer("gym");
  const afterBreakdown = await getStatBreakdown();
  const statKeys: GymStat[] = ["STR", "AGI", "VIT", "END"];
  const statGains: StatMap = { STR: 0, AGI: 0, VIT: 0, END: 0 };
  for (const stat of statKeys) {
    const loadBefore = Math.max(0, afterBreakdown.load[stat] - loadByStat[stat]);
    statGains[stat] = afterBreakdown.derived[stat] - derivedStatFromLoad(loadBefore);
  }

  const exerciseIds = [
    ...new Set(rows.map((row) => row.exerciseId).filter((id): id is string => !!id)),
  ];
  let prXp = 0;
  const prs: Array<{ exercise: string; metric: string; value: number }> = [];
  if (exerciseIds.length > 0) {
    const prRows = await db
      .select({
        exerciseId: personalRecords.exerciseId,
        metric: personalRecords.metric,
        value: personalRecords.value,
        exerciseName: exercises.name,
      })
      .from(personalRecords)
      .innerJoin(exercises, eq(personalRecords.exerciseId, exercises.id))
      .where(eq(personalRecords.date, workout.date));
    for (const pr of prRows) {
      if (!exerciseIds.includes(pr.exerciseId)) continue;
      const prEvent = db
        .select({ xp: xpEvents.xp, ts: xpEvents.ts })
        .from(xpEvents)
        .where(
          and(
            eq(xpEvents.module, "gym"),
            eq(xpEvents.reason, "pr.new"),
            eq(xpEvents.sourceId, `${pr.exerciseId}:${pr.metric}:${workout.date}`),
          ),
        )
        .get();
      if (!prEvent) continue;
      if (prEvent.ts.getTime() < workout.createdAt.getTime()) continue;
      prs.push({ exercise: pr.exerciseName, metric: pr.metric, value: pr.value });
      prXp += prEvent.xp;
    }
  }

  const clearedQuests = await db
    .select({
      id: quests.id,
      kind: quests.kind,
      title: quests.title,
      clearedAt: quests.clearedAt,
    })
    .from(quests)
    .where(and(eq(quests.status, "cleared"), gte(quests.clearedAt, workout.createdAt)));

  let questXp = 0;
  let dungeonXp = 0;
  let questCleared = false;
  const dungeonsCleared: string[] = [];
  for (const quest of clearedQuests) {
    const reason = quest.kind === "daily" ? "quest.daily" : "dungeon.clear";
    const event = db
      .select({ xp: xpEvents.xp })
      .from(xpEvents)
      .where(
        and(
          eq(xpEvents.module, "gym"),
          eq(xpEvents.sourceId, quest.id),
          eq(xpEvents.reason, reason),
        ),
      )
      .get();
    const xp = event?.xp ?? 0;
    if (quest.kind === "daily") {
      questCleared = true;
      questXp += xp;
    } else {
      dungeonXp += xp;
      dungeonsCleared.push(quest.title);
    }
  }

  const xpTotal = workoutAward.xp + prXp + questXp + dungeonXp;
  const beforeInfo = levelProgress(Math.max(0, afterPlayer.xpTotal - xpTotal));

  return {
    workoutId: workout.id,
    date: workout.date,
    durationMin,
    volumeKg,
    setCount: rows.length,
    xpTotal,
    workoutXp: workoutAward.xp,
    questXp,
    dungeonXp,
    prXp,
    prs,
    levelBefore: beforeInfo.level,
    levelAfter: afterPlayer.level,
    rankBefore: beforeInfo.rank,
    rankAfter: afterPlayer.rank,
    statGains,
    statsAfter: afterPlayer.stats,
    achievements: newAchievements.map((def) => ({
      key: def.key,
      name: def.name,
      description: def.description,
    })),
    questCleared,
    dungeonsCleared,
  };
}

export async function discardWorkout(workoutId: string): Promise<void> {
  const db = await getDb();
  const workout = db.select().from(workouts).where(eq(workouts.id, workoutId)).get();
  if (!workout) return;
  if (workout.durationMin != null) throw new Error("Finished workouts cannot be discarded.");
  await db.delete(workouts).where(eq(workouts.id, workoutId));
}

export async function getRecentWorkouts(limit = 5): Promise<RecentWorkout[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: workouts.id,
      date: workouts.date,
      type: workouts.type,
      durationMin: workouts.durationMin,
      xpAwarded: workouts.xpAwarded,
      notes: workouts.notes,
      volumeKg: sql<number>`coalesce(sum(${workoutSets.reps} * ${workoutSets.weightKg}), 0)`,
      setCount: sql<number>`count(${workoutSets.id})`,
    })
    .from(workouts)
    .leftJoin(workoutSets, eq(workoutSets.workoutId, workouts.id))
    .where(sql`${workouts.durationMin} is not null`)
    .groupBy(workouts.id)
    .orderBy(desc(workouts.date), desc(workouts.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    date: row.date,
    type: row.type,
    durationMin: row.durationMin,
    xpAwarded: row.xpAwarded,
    volumeKg: Math.round(Number(row.volumeKg ?? 0)),
    setCount: Number(row.setCount ?? 0),
    notes: row.notes,
  }));
}

export type GymDashboard = {
  today: string;
  name: string;
  player: Player;
  streak: StreakInfo;
  weeklyStreak: number;
  week: { volumeKg: number; sessions: number };
  quest: QuestView | null;
  dungeons: DungeonView[];
  recent: RecentWorkout[];
  penalty: { active: boolean; debt: number; yesterday: string };
  breakdown: StatBreakdown;
  statBudget: { earned: number; spent: number; available: number };
  lastWorkoutDate: string | null;
  trainedToday: boolean;
  daysSinceLastWorkout: number | null;
  system: { dailyCreated: boolean; dungeonsCreated: boolean; failed: number };
};

export async function getGymDashboard(): Promise<GymDashboard> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const system = await ensureGymSystem(today);
  await checkAchievements();

  const [
    name,
    player,
    streak,
    clearedDates,
    week,
    quest,
    dungeons,
    recent,
    penalty,
    breakdown,
    statBudget,
    lastWorkout,
  ] = await Promise.all([
    getHunterName(),
    getPlayer("gym"),
    getGymStreak(today),
    getClearedQuestDates(),
    getWeekSummary(today),
    getDailyQuest(today),
    getDungeons(today),
    getRecentWorkouts(4),
    getPenaltyState(today),
    getStatBreakdown(),
    getStatPointBudget(),
    db
      .select({ date: workouts.date })
      .from(workouts)
      .where(sql`${workouts.durationMin} is not null`)
      .orderBy(desc(workouts.date))
      .limit(1)
      .get(),
  ]);

  const weekStarts = [
    ...new Set(clearedDates.filter((d) => d <= today).map((d) => startOfISOWeek(d))),
  ];
  const weeklyStreak = computeWeekStreak(weekStarts, startOfISOWeek(today));
  const lastWorkoutDate = lastWorkout?.date ?? null;
  let daysSinceLastWorkout: number | null = null;
  if (lastWorkoutDate) {
    const diff = Math.round(
      (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastWorkoutDate}T00:00:00Z`)) / 86_400_000,
    );
    daysSinceLastWorkout = Math.max(0, diff);
  }

  return {
    today,
    name,
    player,
    streak,
    weeklyStreak,
    week,
    quest,
    dungeons,
    recent,
    penalty: { active: penalty.active, debt: penalty.debt, yesterday: penalty.yesterday },
    breakdown,
    statBudget,
    lastWorkoutDate,
    trainedToday: lastWorkoutDate === today,
    daysSinceLastWorkout,
    system: {
      dailyCreated: system.dailyCreated,
      dungeonsCreated: system.dungeonsCreated,
      failed: system.failed,
    },
  };
}

export type GymLogData = {
  today: string;
  exercises: Exercise[];
  active: ActiveWorkout | null;
  templates: typeof WORKOUT_TEMPLATES;
  muscleLabels: typeof MUSCLE_LABELS;
  recent: RecentWorkout[];
};

export async function getGymLogData(): Promise<GymLogData> {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const [exerciseRows, active, recent] = await Promise.all([
    listExercises(),
    getActiveWorkout(today),
    getRecentWorkouts(5),
  ]);
  return {
    today,
    exercises: exerciseRows,
    active,
    templates: WORKOUT_TEMPLATES,
    muscleLabels: MUSCLE_LABELS,
    recent,
  };
}

export type RecordsData = {
  today: string;
  player: Player;
  prs: Array<{
    id: string;
    exerciseId: string;
    exerciseName: string;
    muscleGroup: MuscleGroup;
    metric: string;
    value: number;
    date: string;
  }>;
  history: RecentWorkout[];
  achievements: AchievementState[];
  titles: Array<{ title: string; source: string; unlockedAt: string | null }>;
  activeTitle: string;
  xpSeries: Array<{ date: string; xp: number; total: number; level: number }>;
  muscleVolume: Array<{ muscle: string; label: string; loadKg: number; sets: number }>;
  totals: { workouts: number; prs: number; gymXp: number; volumeKg: number };
};

export async function getGymRecords(): Promise<RecordsData> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  await checkAchievements();

  const [player, prRows, history, achievements, xpRows, setRows, workoutCountRow, volumeRow] =
    await Promise.all([
      getPlayer("gym"),
      db
        .select({
          id: personalRecords.id,
          exerciseId: personalRecords.exerciseId,
          exerciseName: exercises.name,
          muscleGroup: exercises.muscleGroup,
          metric: personalRecords.metric,
          value: personalRecords.value,
          date: personalRecords.date,
        })
        .from(personalRecords)
        .innerJoin(exercises, eq(personalRecords.exerciseId, exercises.id))
        .orderBy(desc(personalRecords.date), asc(exercises.name)),
      getRecentWorkouts(30),
      getAchievements(),
      db
        .select({ ts: xpEvents.ts, xp: xpEvents.xp })
        .from(xpEvents)
        .where(eq(xpEvents.module, "gym")),
      db
        .select({
          muscleGroup: exercises.muscleGroup,
          reps: workoutSets.reps,
          weightKg: workoutSets.weightKg,
          distanceKm: workoutSets.distanceKm,
          durationSec: workoutSets.durationSec,
        })
        .from(workoutSets)
        .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id)),
      db
        .select({ value: sql<number>`count(*)` })
        .from(workouts)
        .where(sql`${workouts.durationMin} is not null`),
      db
        .select({
          value: sql<number>`coalesce(sum(${workoutSets.reps} * ${workoutSets.weightKg}), 0)`,
        })
        .from(workoutSets),
    ]);

  const byDate = new Map<string, number>();
  for (const row of xpRows) {
    const date = formatInTimeZone(row.ts, timezone);
    if (date > today) continue;
    byDate.set(date, (byDate.get(date) ?? 0) + row.xp);
  }
  const xpSeries: RecordsData["xpSeries"] = [];
  if (byDate.size > 0) {
    const windowStart = addDays(today, -29);
    let running = 0;
    for (const [date, xp] of byDate) {
      if (date < windowStart) running += xp;
    }
    for (let i = 29; i >= 0; i -= 1) {
      const date = addDays(today, -i);
      const dayXp = byDate.get(date) ?? 0;
      running += dayXp;
      xpSeries.push({
        date,
        xp: dayXp,
        total: running,
        level: levelProgress(running).level,
      });
    }
  }

  const muscleLoad = new Map<MuscleGroup, { load: number; sets: number }>();
  for (const row of setRows) {
    const entry = muscleLoad.get(row.muscleGroup) ?? { load: 0, sets: 0 };
    entry.load += setLoad(row);
    entry.sets += 1;
    muscleLoad.set(row.muscleGroup, entry);
  }
  const muscleVolume = [...muscleLoad.entries()]
    .map(([muscle, value]) => ({
      muscle,
      label: MUSCLE_LABELS[muscle] ?? muscle,
      loadKg: Math.round(value.load),
      sets: value.sets,
    }))
    .sort((a, b) => b.loadKg - a.loadKg);

  const rankIndex = RANKS.indexOf(player.rank);
  const titles: RecordsData["titles"] = RANKS.slice(0, rankIndex + 1).map((rank) => ({
    title: RANK_TITLES[rank],
    source: `Rank ${rank}`,
    unlockedAt: null,
  }));
  for (const achievement of achievements) {
    if (!achievement.def.title || !achievement.unlockedAt) continue;
    if (titles.some((item) => item.title === achievement.def.title)) continue;
    titles.push({
      title: achievement.def.title,
      source: achievement.def.name,
      unlockedAt: achievement.unlockedAt,
    });
  }
  const selectedTitle = await getHunterTitle();
  const activeTitle =
    selectedTitle && titles.some((item) => item.title === selectedTitle)
      ? selectedTitle
      : player.title;

  return {
    today,
    player,
    prs: prRows,
    history,
    achievements,
    titles,
    activeTitle,
    xpSeries,
    muscleVolume,
    totals: {
      workouts: Number(workoutCountRow[0]?.value ?? 0),
      prs: prRows.length,
      gymXp: player.xpTotal,
      volumeKg: Math.round(Number(volumeRow[0]?.value ?? 0)),
    },
  };
}

/** Used by the log page after finishing to refresh weekly context if needed. */
export async function getWeekContext(date?: string): Promise<{ start: string; end: string }> {
  const day = date ?? todayISO((await getAppSettings()).timezone);
  return { start: startOfISOWeek(day), end: endOfISOWeek(day) };
}

export { gte, lte };
