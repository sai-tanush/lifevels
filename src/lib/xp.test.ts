import { describe, expect, it } from "vitest";
import { levelFromXp, rankForLevel, xpToNextLevel } from "./xp";

describe("shared XP helper (lib/xp)", () => {
  it("uses 100 × level^1.5 with a minimum level of 1", () => {
    expect(xpToNextLevel(1)).toBe(100);
    expect(xpToNextLevel(2)).toBe(283);
    expect(xpToNextLevel(0)).toBe(100);
    expect(xpToNextLevel(-5)).toBe(100);
    expect(xpToNextLevel(10)).toBe(3162);
  });

  it("levels up exactly at the threshold", () => {
    expect(levelFromXp(0)).toMatchObject({
      level: 1,
      rank: "E",
      currentLevelXp: 0,
      xpForNext: 100,
      totalXpAtLevelStart: 0,
    });
    expect(levelFromXp(99)).toMatchObject({
      level: 1,
      currentLevelXp: 99,
      xpForNext: 100,
    });
    // 100 total XP is the first instant of level 2.
    expect(levelFromXp(100)).toMatchObject({
      level: 2,
      currentLevelXp: 0,
      xpForNext: 283,
      totalXpAtLevelStart: 100,
    });
    expect(levelFromXp(382)).toMatchObject({ level: 2, currentLevelXp: 282 });
    expect(levelFromXp(383)).toMatchObject({ level: 3, currentLevelXp: 0 });
  });

  it("maps rank bands and clamps negative/float XP", () => {
    expect(rankForLevel(9)).toBe("E");
    expect(rankForLevel(10)).toBe("D");
    expect(rankForLevel(20)).toBe("C");
    expect(rankForLevel(35)).toBe("B");
    expect(rankForLevel(50)).toBe("A");
    expect(rankForLevel(70)).toBe("S");
    expect(levelFromXp(-100)).toMatchObject({ level: 1, currentLevelXp: 0 });
    expect(levelFromXp(100.9)).toMatchObject({ level: 2, currentLevelXp: 0 });
  });
});
