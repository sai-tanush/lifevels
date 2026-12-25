import { describe, expect, it } from "vitest";
import {
  DISTANCE_RANGE_MESSAGE,
  DURATION_RANGE_MESSAGE,
  IMPLAUSIBLE_SET_NOTE,
  REPS_RANGE_MESSAGE,
  WEIGHT_RANGE_MESSAGE,
  isPlausibleSet,
  validateGymSetValues,
} from "./gym-limits";

describe("gym set limits", () => {
  it.each([
    [{ reps: 1 }, null],
    [{ reps: 1000 }, null],
    [{ reps: 0 }, REPS_RANGE_MESSAGE],
    [{ reps: 1001 }, REPS_RANGE_MESSAGE],
    [{ weightKg: 0 }, null],
    [{ weightKg: 1000 }, null],
    [{ weightKg: 1000.5 }, WEIGHT_RANGE_MESSAGE],
    [{ weightKg: -1 }, WEIGHT_RANGE_MESSAGE],
    [{ durationSec: 0 }, null],
    [{ durationSec: 86_400 }, null],
    [{ durationSec: 86_401 }, DURATION_RANGE_MESSAGE],
    [{ distanceKm: 0 }, null],
    [{ distanceKm: 1000 }, null],
    [{ distanceKm: 1000.1 }, DISTANCE_RANGE_MESSAGE],
  ])("validates %j", (values, expected) => {
    expect(validateGymSetValues(values)).toBe(expected);
  });

  it("uses plain limit messages", () => {
    expect(REPS_RANGE_MESSAGE).toBe("Reps must be between 1 and 1000.");
    expect(WEIGHT_RANGE_MESSAGE).toBe("Weight must be between 0 and 1000 kg.");
    expect(DURATION_RANGE_MESSAGE).toBe("Duration must be between 0 and 86400 seconds.");
    expect(DISTANCE_RANGE_MESSAGE).toBe("Distance must be between 0 and 1000 km.");
    expect(IMPLAUSIBLE_SET_NOTE).toBe("Logged. Too high to count for XP.");
  });
});

describe("plausibility rule", () => {
  it.each([
    [{ reps: 10, weightKg: 100 }, true],
    [{ reps: 5, weightKg: 400 }, true], // est. 1RM 466.7 kg
    [{ reps: 100, weightKg: 100 }, true], // right at the boundary
    [{ reps: 10, weightKg: 601 }, false], // est. 1RM 801.3 kg
    [{ reps: 101, weightKg: 101 }, false], // >100 reps and >100 kg
    [{ reps: 200, weightKg: 400 }, false],
    [{ reps: 500, weightKg: 50 }, false], // est. 1RM 883.3 kg
    [{ reps: 500, weightKg: null }, true], // bodyweight
    [{ reps: 200, weightKg: 0 }, true], // 200 push-ups at bodyweight
    [{ reps: 101, weightKg: 100 }, true], // weight not above 100 kg
    [{ reps: 1, weightKg: 22.5 }, true], // decimal weight, single rep
    [{ reps: 1, weightKg: 600 }, false], // Epley 1RM 620 kg
    [{ reps: null, distanceKm: 5 }, true],
  ])("%j -> %s", (set, expected) => {
    expect(isPlausibleSet(set)).toBe(expected);
  });
});
