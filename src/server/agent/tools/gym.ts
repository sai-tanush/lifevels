import { z } from "zod";
import {
  addWorkoutSet,
  discardWorkout,
  finishWorkout,
  getRecentWorkouts,
  listExercises,
  startWorkout,
} from "@/server/services/gym";
import { GYM_SET_LIMITS, REPS_RANGE_MESSAGE, WEIGHT_RANGE_MESSAGE } from "@/lib/gym-limits";
import { resolveNamed } from "../names";
import { defineTool } from "../registry";

export const listWorkoutsRecentTool = defineTool<{ limit?: number }>({
  name: "list_workouts_recent",
  description: "List recent finished workouts.",
  scope: "gym:read",
  risk: "read",
  input: z.object({ limit: z.number().int().min(1).max(20).optional() }),
  async run(input) {
    const workouts = await getRecentWorkouts(input.limit ?? 5);
    return {
      result: {
        workouts: workouts.map((workout) => ({
          id: workout.id,
          date: workout.date,
          type: workout.type,
          durationMin: workout.durationMin,
          volumeKg: workout.volumeKg,
          setCount: workout.setCount,
          xpAwarded: workout.xpAwarded,
          notes: workout.notes,
        })),
      },
    };
  },
});

const setSchema = z.object({
  reps: z.number().int().min(GYM_SET_LIMITS.repsMin, REPS_RANGE_MESSAGE).max(GYM_SET_LIMITS.repsMax, REPS_RANGE_MESSAGE),
  weightKg: z
    .number()
    .min(GYM_SET_LIMITS.weightMinKg, WEIGHT_RANGE_MESSAGE)
    .max(GYM_SET_LIMITS.weightMaxKg, WEIGHT_RANGE_MESSAGE)
    .optional(),
});

type LogWorkoutInput = {
  exercise: string;
  sets: Array<{ reps: number; weightKg?: number }>;
};

async function resolveExercise(query: string) {
  const exercises = await listExercises();
  return resolveNamed(exercises, query, {
    field: "exercise",
    getName: (exercise) => exercise.name,
    getId: (exercise) => exercise.id,
    allowSubstring: false,
  });
}

export const logWorkoutTool = defineTool<LogWorkoutInput>({
  name: "log_workout",
  description: "Propose a workout for one existing exercise with sets of reps and weight (kg).",
  scope: "gym:write",
  risk: "write",
  input: z.object({
    exercise: z.string().trim().min(1, "Name an exercise.").max(100),
    sets: z.array(setSchema).min(1, "Add at least one set.").max(20, "Keep it to 20 sets or fewer."),
  }),
  async preview(input, context) {
    const exercise = await resolveExercise(input.exercise);
    return {
      title: `Log workout: ${exercise.name}`,
      lines: [
        `Exercise: ${exercise.name}`,
        `Sets: ${input.sets.map((set) => `${set.reps} × ${set.weightKg ?? 0} kg`).join(", ")}`,
        `Date: ${context.today}`,
      ],
      risk: "write",
    };
  },
  async run(input) {
    const exercise = await resolveExercise(input.exercise);
    const workout = await startWorkout({ type: "strength", notes: "Logged by agent" });
    try {
      for (const set of input.sets) {
        await addWorkoutSet({
          workoutId: workout.id,
          exerciseId: exercise.id,
          reps: set.reps,
          weightKg: set.weightKg ?? 0,
        });
      }
      const summary = await finishWorkout({ workoutId: workout.id });
      return {
        result: {
          workoutId: workout.id,
          date: summary.date,
          exercise: exercise.name,
          sets: input.sets.length,
          durationMin: summary.durationMin,
          volumeKg: summary.volumeKg,
          xpTotal: summary.xpTotal,
          questCleared: summary.questCleared,
          dungeonsCleared: summary.dungeonsCleared,
          prs: summary.prs,
        },
      };
    } catch (error) {
      await discardWorkout(workout.id).catch(() => undefined);
      throw error;
    }
  },
});
