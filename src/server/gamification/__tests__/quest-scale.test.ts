import { describe, expect, it } from "vitest";
import {
  RANK_SCALE,
  formatRankScale,
  scaleRequirements,
  scaleTarget,
} from "@/lib/quest-scale";

const base = [
  { exercise: "Push-ups", target: 20, unit: "reps" },
  { exercise: "Plank", target: 2, unit: "min" },
  { exercise: "Running", target: 1, unit: "km" },
];

describe("quest rank scaling", () => {
  it("keeps rank E base targets achievable for a new player", () => {
    expect(scaleRequirements(base, "E")).toEqual(base);
  });

  it("scales all target units smoothly by rank", () => {
    expect(scaleRequirements(base, "D")).toEqual([
      { exercise: "Push-ups", target: 25, unit: "reps" },
      { exercise: "Plank", target: 2.5, unit: "min" },
      { exercise: "Running", target: 1, unit: "km" },
    ]);
    expect(scaleRequirements(base, "S")).toEqual([
      { exercise: "Push-ups", target: 40, unit: "reps" },
      { exercise: "Plank", target: 4, unit: "min" },
      { exercise: "Running", target: 2, unit: "km" },
    ]);
  });

  it("rounds small targets sensibly instead of jumping to 5 of any unit", () => {
    expect(scaleTarget(30, "sec")).toBe(30);
    expect(scaleTarget(2, "min")).toBe(2);
    expect(scaleTarget(1, "km")).toBe(1);
    expect(RANK_SCALE.D).toBe(1.15);
  });

  it("formats rank factors for the template window", () => {
    expect(formatRankScale(RANK_SCALE.E)).toBe("1");
    expect(formatRankScale(RANK_SCALE.D)).toBe("1.15");
    expect(formatRankScale(RANK_SCALE.B)).toBe("1.5");
  });
});
