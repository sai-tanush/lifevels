/** Shared gym set limits and plausibility rules used by client and server. */

export const GYM_SET_LIMITS = {
  repsMin: 1,
  repsMax: 1000,
  weightMinKg: 0,
  weightMaxKg: 1000,
  durationMinSec: 0,
  durationMaxSec: 86_400,
  distanceMinKm: 0,
  distanceMaxKm: 1000,
} as const;

export const GYM_SESSION_XP_CAP = 400;
export const GYM_DAILY_XP_CAP = 1000;

export const REPS_RANGE_MESSAGE = `Reps must be between ${GYM_SET_LIMITS.repsMin} and ${GYM_SET_LIMITS.repsMax}.`;
export const WEIGHT_RANGE_MESSAGE = `Weight must be between ${GYM_SET_LIMITS.weightMinKg} and ${GYM_SET_LIMITS.weightMaxKg} kg.`;
export const DURATION_RANGE_MESSAGE = `Duration must be between ${GYM_SET_LIMITS.durationMinSec} and ${GYM_SET_LIMITS.durationMaxSec} seconds.`;
export const DISTANCE_RANGE_MESSAGE = `Distance must be between ${GYM_SET_LIMITS.distanceMinKm} and ${GYM_SET_LIMITS.distanceMaxKm} km.`;

export const IMPLAUSIBLE_SET_NOTE = "Logged. Too high to count for XP.";

export const PLAUSIBLE_ONE_RM_MAX_KG = 600;
export const PLAUSIBLE_REPS_MAX = 100;
export const PLAUSIBLE_WEIGHT_MAX_KG = 100;

export type GymSetValues = {
  reps?: number | null;
  weightKg?: number | null;
  durationSec?: number | null;
  distanceKm?: number | null;
};

/** Epley estimated one-rep max, rounded to 0.1 kg. */
export function estimateOneRm(weightKg: number, reps: number): number {
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

/** Returns the first plain-language limit error, or null when the set values are allowed. */
export function validateGymSetValues(values: GymSetValues): string | null {
  const { reps, weightKg, durationSec, distanceKm } = values;
  if (reps != null) {
    if (
      !Number.isFinite(reps) ||
      reps < GYM_SET_LIMITS.repsMin ||
      reps > GYM_SET_LIMITS.repsMax
    ) {
      return REPS_RANGE_MESSAGE;
    }
  }
  if (weightKg != null) {
    if (
      !Number.isFinite(weightKg) ||
      weightKg < GYM_SET_LIMITS.weightMinKg ||
      weightKg > GYM_SET_LIMITS.weightMaxKg
    ) {
      return WEIGHT_RANGE_MESSAGE;
    }
  }
  if (durationSec != null) {
    if (
      !Number.isFinite(durationSec) ||
      durationSec < GYM_SET_LIMITS.durationMinSec ||
      durationSec > GYM_SET_LIMITS.durationMaxSec
    ) {
      return DURATION_RANGE_MESSAGE;
    }
  }
  if (distanceKm != null) {
    if (
      !Number.isFinite(distanceKm) ||
      distanceKm < GYM_SET_LIMITS.distanceMinKm ||
      distanceKm > GYM_SET_LIMITS.distanceMaxKm
    ) {
      return DISTANCE_RANGE_MESSAGE;
    }
  }
  return null;
}

/**
 * A set is implausible when its estimated 1RM is above 600 kg, or when it
 * combines more than 100 reps with more than 100 kg. Cardio and bodyweight
 * sets (no positive weight) always pass.
 */
export function isPlausibleSet(set: GymSetValues): boolean {
  const reps = set.reps ?? 0;
  const weightKg = set.weightKg ?? 0;
  if (reps <= 0 || weightKg <= 0) return true;
  if (reps > PLAUSIBLE_REPS_MAX && weightKg > PLAUSIBLE_WEIGHT_MAX_KG) return false;
  return estimateOneRm(weightKg, reps) <= PLAUSIBLE_ONE_RM_MAX_KG;
}
