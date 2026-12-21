import type { WorkoutType } from "@/server/services/gym";
import type { StravaActivity } from "./types";

export type StravaActivityKind = "cardio" | "strength" | "mobility" | "sport";

export type StravaMapping = {
  kind: StravaActivityKind;
  workoutType: WorkoutType;
  exerciseName: string;
  stat: "STR" | "AGI" | "VIT" | "END";
  /** Human-friendly sport label, used to look up a matching hobby tracker. */
  sportName: string | null;
};

const STRENGTH_TYPES = new Set([
  "weighttraining",
  "workout",
  "crossfit",
  "crosstraining",
  "highintensityintervaltraining",
]);

const MOBILITY_TYPES = new Set(["yoga", "pilates"]);

const SPORT_TYPES = new Set([
  "badminton",
  "tennis",
  "tabletennis",
  "squash",
  "racquetball",
  "pickleball",
  "basketball",
  "football",
  "soccer",
  "cricket",
  "golf",
  "volleyball",
  "baseball",
  "softball",
  "rockclimbing",
  "iceskate",
  "inlineskate",
  "skateboard",
  "surfing",
  "windsurf",
  "kitesurf",
  "standuppaddling",
  "kayaking",
  "canoeing",
  "sail",
]);

function typeKey(rawType: string): string {
  return rawType.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** "TableTennis" -> "Table Tennis", "badminton" -> "Badminton". */
export function formatSportName(rawType: string): string {
  const spaced = rawType
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!spaced) return "Sport";
  return spaced
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Case- and punctuation-insensitive key so "Table Tennis" matches "TableTennis". */
export function trackerMatchKey(value: string): string {
  return typeKey(value);
}

function cardioExercise(rawType: string): string {
  const key = typeKey(rawType);
  if (key === "run" || key === "trailrun" || key === "virtualrun") return "Running";
  if (key === "walk") return "Walking";
  if (
    key === "ride" ||
    key === "gravelride" ||
    key === "mountainbikeride" ||
    key === "virtualride" ||
    key === "ebikeride" ||
    key === "emountainbikeride" ||
    key === "velomobile"
  ) {
    return "Cycling";
  }
  if (key === "swim") return "Swimming";
  if (key === "hike" || key === "snowshoe") return "Hiking";
  if (key === "rowing" || key === "virtualrow") return "Rowing";
  return "Cardio";
}

export function mapStravaActivity(
  activity: Pick<StravaActivity, "rawType">,
): StravaMapping {
  const rawType = activity.rawType?.trim() || "Workout";
  const key = typeKey(rawType);

  if (STRENGTH_TYPES.has(key)) {
    return {
      kind: "strength",
      workoutType: "strength",
      exerciseName: "Strength Training",
      stat: "STR",
      sportName: null,
    };
  }
  if (MOBILITY_TYPES.has(key)) {
    return {
      kind: "mobility",
      workoutType: "mobility",
      exerciseName: key === "yoga" ? "Yoga" : formatSportName(rawType),
      stat: "VIT",
      sportName: null,
    };
  }
  if (SPORT_TYPES.has(key)) {
    const sportName = formatSportName(rawType);
    return {
      kind: "sport",
      workoutType: "sport",
      exerciseName: sportName,
      stat: "AGI",
      sportName,
    };
  }
  return {
    kind: "cardio",
    workoutType: "cardio",
    exerciseName: cardioExercise(rawType),
    stat: "END",
    sportName: null,
  };
}

export function stravaSourceId(externalId: string | number): string {
  return `strava:${externalId}`;
}
