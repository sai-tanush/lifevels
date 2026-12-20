import type { ActiveWorkout, SetRow } from "@/server/services/gym";
import type { DungeonView, QuestView } from "@/server/gamification";
import type { Workout } from "@/server/db/schema";
import type {
  DungeonViewClient,
  QuestProgressRowClient,
  QuestViewClient,
  SetRowClient,
  WorkoutClient,
} from "@/components/hunter/types";

function serializeRows(rows: QuestView["rows"]): QuestProgressRowClient[] {
  return rows.map((row) => ({
    index: row.index,
    requirement: row.requirement,
    auto: row.auto,
    manual: row.manual,
    current: row.current,
    target: row.target,
    done: row.done,
  }));
}

export function serializeQuestView(view: QuestView): QuestViewClient {
  return {
    quest: {
      id: view.quest.id,
      date: view.quest.date,
      kind: view.quest.kind,
      title: view.quest.title,
      requirements: view.quest.requirements,
      status: view.quest.status,
      rewardXp: view.quest.rewardXp,
      penaltyXp: view.quest.penaltyXp,
      clearedAt: view.quest.clearedAt ? view.quest.clearedAt.toISOString() : null,
    },
    rows: serializeRows(view.rows),
    percent: view.percent,
    complete: view.complete,
  };
}

export function serializeDungeonView(view: DungeonView): DungeonViewClient {
  return {
    ...serializeQuestView(view),
    weekStart: view.weekStart,
    weekEnd: view.weekEnd,
  };
}

export function serializeWorkout(workout: Workout): WorkoutClient {
  return {
    id: workout.id,
    date: workout.date,
    type: workout.type,
    durationMin: workout.durationMin,
    notes: workout.notes,
    xpAwarded: workout.xpAwarded,
    createdAt: workout.createdAt.toISOString(),
  };
}

export function serializeSetRows(rows: SetRow[]): SetRowClient[] {
  return rows.map((row) => ({
    id: row.id,
    setNo: row.setNo,
    reps: row.reps,
    weightKg: row.weightKg,
    durationSec: row.durationSec,
    distanceKm: row.distanceKm,
    exerciseId: row.exerciseId,
    exerciseName: row.exerciseName,
    muscleGroup: row.muscleGroup,
    stat: row.stat,
  }));
}

export function serializeActiveWorkout(active: ActiveWorkout | null): {
  workout: WorkoutClient;
  sets: SetRowClient[];
} | null {
  if (!active) return null;
  return {
    workout: serializeWorkout(active.workout),
    sets: serializeSetRows(active.sets),
  };
}
