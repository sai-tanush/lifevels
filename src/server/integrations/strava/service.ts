import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { formatInTimeZone } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import {
  exercises,
  externalActivities,
  personalRecords,
  trackerLogs,
  trackers,
  workoutSets,
  workouts,
  xpEvents,
  type ExternalActivity,
  type GymStat,
  type MuscleGroup,
  type Tracker,
  WORKOUT_TYPES,
} from "@/server/db/schema";

type WorkoutType = (typeof WORKOUT_TYPES)[number];
import { award, checkAchievements, completeReadyQuests, xpForWorkout } from "@/server/gamification";
import { getAppSettings } from "@/server/settings";
import { STRAVA_PROVIDER } from "./config";
import {
  deleteExternalIdentitiesForUser,
  deleteExternalIdentity,
} from "./identities";
import { mapStravaActivity, stravaSourceId, trackerMatchKey, type StravaMapping } from "./mapping";
import { deleteStravaIntegration, getStravaSettings } from "./store";
import type { StravaActivity } from "./types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function exerciseGroupFor(mapping: StravaMapping): MuscleGroup {
  if (mapping.kind === "strength") return "full_body";
  if (mapping.kind === "mobility") return "mobility";
  if (mapping.kind === "sport") return "cardio";
  if (mapping.exerciseName === "Running" || mapping.exerciseName === "Cardio") return "cardio";
  return "cardio";
}

async function ensureExercise(
  name: string,
  muscleGroup: MuscleGroup,
  stat: GymStat,
): Promise<{ id: string; name: string }> {
  const db = await getDb();
  const existing = db.select().from(exercises).where(eq(exercises.name, name)).get();
  if (existing) return { id: existing.id, name: existing.name };
  db.insert(exercises)
    .values({ name, muscleGroup, stat })
    .onConflictDoNothing()
    .run();
  const row = db.select().from(exercises).where(eq(exercises.name, name)).get();
  if (!row) throw new Error(`Could not create exercise "${name}".`);
  return { id: row.id, name: row.name };
}

async function findMatchingTracker(sportName: string, rawType: string): Promise<Tracker | null> {
  const db = await getDb();
  const wanted = new Set([trackerMatchKey(sportName), trackerMatchKey(rawType)].filter(Boolean));
  const all = db.select().from(trackers).all();
  return all.find((tracker) => wanted.has(trackerMatchKey(tracker.name))) ?? null;
}

async function upsertDistancePr(
  exerciseId: string,
  distanceKm: number,
  date: string,
  sessionStart?: Date,
): Promise<void> {
  const db = await getDb();
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return;
  const existing = db
    .select()
    .from(personalRecords)
    .where(
      and(eq(personalRecords.exerciseId, exerciseId), eq(personalRecords.metric, "distance")),
    )
    .get();
  if (existing && distanceKm <= existing.value) return;
  if (existing) {
    await db
      .update(personalRecords)
      .set({ value: distanceKm, date, updatedAt: new Date() })
      .where(eq(personalRecords.id, existing.id));
  } else {
    await db.insert(personalRecords).values({
      exerciseId,
      metric: "distance",
      value: distanceKm,
      date,
    });
  }
  await award({
    module: "gym",
    sourceId: `${exerciseId}:distance:${date}`,
    reason: "pr.new",
    sessionStart,
  });
}

async function deleteStravaXp(externalId: string): Promise<void> {
  const db = await getDb();
  await db
    .delete(xpEvents)
    .where(
      and(
        eq(xpEvents.sourceId, stravaSourceId(externalId)),
        inArray(xpEvents.module, ["gym", "hobbies"]),
      ),
    );
}

async function removeLinkedRows(row: Pick<ExternalActivity, "workoutId" | "trackerLogId">, externalId: string): Promise<void> {
  const db = await getDb();
  if (row.workoutId) {
    await db.delete(workouts).where(eq(workouts.id, row.workoutId));
  }
  if (row.trackerLogId) {
    await db.delete(trackerLogs).where(eq(trackerLogs.id, row.trackerLogId));
  }
  await deleteStravaXp(externalId);
}

async function deleteActivityRowAndData(row: ExternalActivity): Promise<void> {
  const db = await getDb();
  await removeLinkedRows(row, row.externalId);
  await db.delete(externalActivities).where(eq(externalActivities.id, row.id));
}

export type ImportResult = {
  action: "created" | "updated" | "skipped";
  externalId: string;
  workoutId: string | null;
  trackerLogId: string | null;
};

/**
 * Imports one Strava activity into the user's gym or tracker data. Idempotent
 * per (provider, external_id): re-importing updates the existing mapping.
 */
export async function importStravaActivity(activity: StravaActivity): Promise<ImportResult> {
  const db = await getDb();
  const externalId = String(activity.id);
  const { timezone } = await getAppSettings();
  const existing = db
    .select()
    .from(externalActivities)
    .where(
      and(
        eq(externalActivities.provider, STRAVA_PROVIDER),
        eq(externalActivities.externalId, externalId),
      ),
    )
    .get();

  const action: ImportResult["action"] = existing ? "updated" : "created";
  if (existing) {
    await removeLinkedRows(existing, externalId);
    await db.delete(externalActivities).where(eq(externalActivities.id, existing.id));
  }

  const mapping = mapStravaActivity(activity);
  const date = formatInTimeZone(activity.startedAt, timezone);
  const durationSec = Math.max(1, Math.round(activity.durationSec || 1));
  const durationMin = Math.max(1, Math.round(durationSec / 60));
  const title = activity.title.trim().slice(0, 240) || "Strava workout";

  let workoutId: string | null = null;
  let trackerLogId: string | null = null;

  if (mapping.kind === "sport") {
    const tracker = await findMatchingTracker(mapping.sportName ?? activity.rawType, activity.rawType);
    if (tracker) {
      const value =
        tracker.kind === "duration"
          ? Math.max(1, Math.round(durationSec / 60))
          : tracker.kind === "number"
            ? Math.max(1, round2(activity.distanceM != null ? activity.distanceM / 1000 : 1))
            : 1;
      const [log] = await db
        .insert(trackerLogs)
        .values({
          trackerId: tracker.id,
          date,
          value,
          note: title,
          meta: { durationMin },
        })
        .returning();
      trackerLogId = log.id;
      await award({
        module: "hobbies",
        sourceId: stravaSourceId(externalId),
        reason: "tracker.log",
      });
    }
  }

  if (!trackerLogId) {
    const exercise = await ensureExercise(
      mapping.exerciseName,
      exerciseGroupFor(mapping),
      mapping.stat,
    );
    const distanceKm =
      activity.distanceM != null && activity.distanceM > 0
        ? round2(activity.distanceM / 1000)
        : null;
    const latestXp = db
      .select({ value: sql<number>`coalesce(max(${xpEvents.ts}), 0)` })
      .from(xpEvents)
      .get();
    const latestWorkout = db
      .select({ value: sql<number>`coalesce(max(${workouts.createdAt}), 0)` })
      .from(workouts)
      .get();
    const createdAt = new Date(
      Math.max(Date.now(), Number(latestXp?.value ?? 0) + 1, Number(latestWorkout?.value ?? 0) + 1),
    );
    const [workout] = await db
      .insert(workouts)
      .values({
        date,
        type: mapping.workoutType,
        durationMin,
        notes: title,
        createdAt,
      })
      .returning();
    workoutId = workout.id;

    await db.insert(workoutSets).values({
      workoutId: workout.id,
      exerciseId: exercise.id,
      setNo: 1,
      durationSec,
      distanceKm: mapping.kind === "cardio" ? distanceKm : null,
    });

    if (mapping.kind === "cardio" && distanceKm && distanceKm > 0) {
      await upsertDistancePr(exercise.id, distanceKm, date, workout.createdAt);
    }

    const workoutAward = await award({
      module: "gym",
      sourceId: stravaSourceId(externalId),
      reason: "workout.finish",
      xp: xpForWorkout(durationMin, 0),
      stat: mapping.stat,
      sessionStart: workout.createdAt,
    });
    await db
      .update(workouts)
      .set({ xpAwarded: workoutAward.xp, updatedAt: new Date() })
      .where(eq(workouts.id, workout.id));

    await completeReadyQuests(date, { sessionStart: workout.createdAt });
    await checkAchievements();
  }

  await db.insert(externalActivities).values({
    provider: STRAVA_PROVIDER,
    externalId,
    kind: mapping.kind,
    startedAt: activity.startedAt,
    durationSec,
    distanceM: activity.distanceM,
    calories: activity.calories,
    avgHr: activity.avgHr,
    title,
    rawType: activity.rawType,
    workoutId,
    trackerLogId,
  });

  return { action, externalId, workoutId, trackerLogId };
}

/** Deletes a previously imported Strava activity and its linked workout or log. */
export async function deleteStravaActivity(externalId: string): Promise<boolean> {
  const db = await getDb();
  const row = db
    .select()
    .from(externalActivities)
    .where(
      and(
        eq(externalActivities.provider, STRAVA_PROVIDER),
        eq(externalActivities.externalId, externalId),
      ),
    )
    .get();
  if (!row) return false;
  await deleteActivityRowAndData(row);
  return true;
}

export async function listStravaExternalActivities(): Promise<ExternalActivity[]> {
  const db = await getDb();
  return db
    .select()
    .from(externalActivities)
    .where(eq(externalActivities.provider, STRAVA_PROVIDER));
}

export async function countStravaActivities(): Promise<number> {
  const rows = await listStravaExternalActivities();
  return rows.length;
}

export async function getStravaImportedWorkoutIds(workoutIds: string[]): Promise<string[]> {
  if (workoutIds.length === 0) return [];
  const db = await getDb();
  const rows = await db
    .select({ workoutId: externalActivities.workoutId })
    .from(externalActivities)
    .where(
      and(
        eq(externalActivities.provider, STRAVA_PROVIDER),
        inArray(externalActivities.workoutId, workoutIds),
      ),
    );
  return Array.from(
    new Set(rows.map((row) => row.workoutId).filter((id): id is string => Boolean(id))),
  );
}

export type StravaDuplicate = {
  externalActivityId: string;
  externalId: string;
  importedWorkoutId: string;
  importedTitle: string | null;
  importedType: WorkoutType;
  importedDate: string;
  startedAt: string;
  durationSec: number;
  manualWorkoutId: string;
  manualDate: string;
  manualDurationMin: number;
  manualNotes: string | null;
};

const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;
const DUPLICATE_DURATION_TOLERANCE = 0.2;

export function isPossibleDuplicate(
  imported: { startedAt: Date; durationSec: number; type: WorkoutType },
  manual: { createdAt: Date; durationMin: number | null; type: WorkoutType },
): boolean {
  if (manual.durationMin == null) return false;
  if (manual.type !== imported.type) return false;
  if (Math.abs(manual.createdAt.getTime() - imported.startedAt.getTime()) > DUPLICATE_WINDOW_MS) {
    return false;
  }
  const manualSec = manual.durationMin * 60;
  const reference = Math.max(manualSec, imported.durationSec);
  if (reference <= 0) return false;
  return Math.abs(manualSec - imported.durationSec) <= reference * DUPLICATE_DURATION_TOLERANCE;
}

/** Finds imported Strava workouts that look like a manually logged workout. */
export async function findStravaDuplicates(): Promise<StravaDuplicate[]> {
  const db = await getDb();
  const importedRows = await db
    .select({
      activity: externalActivities,
      workout: workouts,
    })
    .from(externalActivities)
    .innerJoin(workouts, eq(externalActivities.workoutId, workouts.id))
    .where(and(eq(externalActivities.provider, STRAVA_PROVIDER), isNotNull(externalActivities.workoutId)));
  if (importedRows.length === 0) return [];

  const allWorkouts = await db.select().from(workouts).where(isNotNull(workouts.durationMin));
  const linked = await db
    .select({ workoutId: externalActivities.workoutId })
    .from(externalActivities)
    .where(isNotNull(externalActivities.workoutId));
  const linkedIds = new Set(linked.map((row) => row.workoutId).filter((id): id is string => Boolean(id)));
  const manualWorkouts = allWorkouts.filter((workout) => !linkedIds.has(workout.id));

  const duplicates: StravaDuplicate[] = [];
  for (const { activity, workout } of importedRows) {
    const matches = manualWorkouts
      .filter((manual) =>
        isPossibleDuplicate(
          { startedAt: activity.startedAt, durationSec: activity.durationSec, type: workout.type },
          { createdAt: manual.createdAt, durationMin: manual.durationMin, type: manual.type },
        ),
      )
      .sort(
        (a, b) =>
          Math.abs(a.createdAt.getTime() - activity.startedAt.getTime()) -
          Math.abs(b.createdAt.getTime() - activity.startedAt.getTime()),
      );
    const manual = matches[0];
    if (!manual) continue;
    duplicates.push({
      externalActivityId: activity.id,
      externalId: activity.externalId,
      importedWorkoutId: workout.id,
      importedTitle: activity.title,
      importedType: workout.type,
      importedDate: workout.date,
      startedAt: activity.startedAt.toISOString(),
      durationSec: activity.durationSec,
      manualWorkoutId: manual.id,
      manualDate: manual.date,
      manualDurationMin: manual.durationMin ?? 0,
      manualNotes: manual.notes,
    });
  }
  return duplicates.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** Keeps the manual workout and deletes the imported duplicate. */
export async function mergeStravaDuplicate(
  importedWorkoutId: string,
  manualWorkoutId?: string | null,
): Promise<boolean> {
  const db = await getDb();
  const row = db
    .select()
    .from(externalActivities)
    .where(
      and(
        eq(externalActivities.provider, STRAVA_PROVIDER),
        eq(externalActivities.workoutId, importedWorkoutId),
      ),
    )
    .get();
  if (!row) return false;
  if (manualWorkoutId) {
    const manual = db.select().from(workouts).where(eq(workouts.id, manualWorkoutId)).get();
    if (!manual) return false;
    const manualIsImported = db
      .select({ id: externalActivities.id })
      .from(externalActivities)
      .where(eq(externalActivities.workoutId, manualWorkoutId))
      .get();
    if (manualIsImported) return false;
  }
  await deleteActivityRowAndData(row);
  return true;
}

export type DisconnectStravaInput = {
  keepImported: boolean;
  userId?: string | null;
};

/** Removes Strava tokens, identity mapping and (optionally) imported workout data. */
export async function disconnectStrava(
  input: DisconnectStravaInput,
): Promise<{ removedImports: number }> {
  const db = await getDb();
  const settings = await getStravaSettings();
  let removedImports = 0;
  if (!input.keepImported) {
    const rows = await db
      .select()
      .from(externalActivities)
      .where(eq(externalActivities.provider, STRAVA_PROVIDER));
    for (const row of rows) {
      await deleteActivityRowAndData(row);
      removedImports += 1;
    }
  }
  await deleteStravaIntegration();
  if (input.userId) {
    deleteExternalIdentitiesForUser(STRAVA_PROVIDER, input.userId);
  } else if (settings.athleteId) {
    deleteExternalIdentity(STRAVA_PROVIDER, settings.athleteId);
  }
  return { removedImports };
}

/** Handles a Strava deauthorization: drop tokens and the athlete mapping, keep imported data. */
export async function deauthorizeStravaForUser(userId: string): Promise<void> {
  await deleteStravaIntegration();
  deleteExternalIdentitiesForUser(STRAVA_PROVIDER, userId);
}

export { removeLinkedRows };
