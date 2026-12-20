import type { Metadata } from "next";
import { WORKOUT_TYPES } from "@/server/db/schema";
import { getGymLogData } from "@/server/services/gym";
import { getGymPlayer } from "@/server/gamification";
import { WorkoutLogger } from "@/components/hunter/workout-logger";
import { serializeActiveWorkout } from "../serialize";

export const metadata: Metadata = { title: "Log Workout" };

export default async function GymLogPage() {
  const [data, player] = await Promise.all([getGymLogData(), getGymPlayer()]);
  const muscleLabels: Record<string, string> = { ...data.muscleLabels };
  return (
    <>
      <h1 className="sr-only">Log Workout</h1>
      <WorkoutLogger
        exercises={data.exercises.map((exercise) => ({
          id: exercise.id,
          name: exercise.name,
          muscleGroup: exercise.muscleGroup,
          stat: exercise.stat,
        }))}
        initialActive={serializeActiveWorkout(data.active)}
        templates={data.templates}
        muscleLabels={muscleLabels}
        workoutTypes={WORKOUT_TYPES}
        recent={data.recent}
        initialPlayer={{ level: player.level, rank: player.rank }}
      />
    </>
  );
}
