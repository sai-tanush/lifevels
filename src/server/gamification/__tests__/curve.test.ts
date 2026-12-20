import { describe, expect, it } from "vitest";
import {
  RANK_RANGES,
  RANKS,
  RANK_TITLES,
  levelProgress,
  rankForLevel,
  rankProgress,
  titleForLevel,
  xpForLevel,
  xpToReachLevel,
} from "../curve";

describe("xpForLevel", () => {
  it("follows round(100 × level^1.5)", () => {
    expect(xpForLevel(1)).toBe(100);
    expect(xpForLevel(2)).toBe(283);
    expect(xpForLevel(3)).toBe(520);
    expect(xpForLevel(4)).toBe(800);
    expect(xpForLevel(10)).toBe(3162);
  });

  it("clamps invalid input to level 1", () => {
    expect(xpForLevel(0)).toBe(100);
    expect(xpForLevel(-4)).toBe(100);
  });
});

describe("levelProgress", () => {
  it("starts at level 1 with 0 XP", () => {
    const progress = levelProgress(0);
    expect(progress).toMatchObject({
      level: 1,
      rank: "E",
      title: "Initiate",
      xpInto: 0,
      xpNext: 100,
      xpAtLevelStart: 0,
    });
  });

  it("rolls over exactly at the threshold", () => {
    expect(levelProgress(99)).toMatchObject({ level: 1, xpInto: 99 });
    expect(levelProgress(100)).toMatchObject({ level: 2, xpInto: 0, xpNext: 283 });
    expect(levelProgress(382)).toMatchObject({ level: 2, xpInto: 282 });
    expect(levelProgress(383)).toMatchObject({ level: 3, xpInto: 0 });
  });

  it("treats cumulative thresholds as the start of each level", () => {
    for (const level of [1, 2, 5, 10, 20, 35, 50, 70]) {
      const threshold = xpToReachLevel(level);
      expect(levelProgress(threshold).level).toBe(level);
      if (level > 1) {
        expect(levelProgress(threshold - 1).level).toBe(level - 1);
      }
    }
  });

  it("handles negative XP as level 1", () => {
    expect(levelProgress(-50)).toMatchObject({ level: 1, xpInto: 0 });
  });
});

describe("ranks", () => {
  it("maps the documented level bands", () => {
    expect(rankForLevel(1)).toBe("E");
    expect(rankForLevel(9)).toBe("E");
    expect(rankForLevel(10)).toBe("D");
    expect(rankForLevel(19)).toBe("D");
    expect(rankForLevel(20)).toBe("C");
    expect(rankForLevel(34)).toBe("C");
    expect(rankForLevel(35)).toBe("B");
    expect(rankForLevel(49)).toBe("B");
    expect(rankForLevel(50)).toBe("A");
    expect(rankForLevel(69)).toBe("A");
    expect(rankForLevel(70)).toBe("S");
    expect(rankForLevel(140)).toBe("S");
  });

  it("has one contiguous range per rank", () => {
    expect(RANKS).toEqual(["E", "D", "C", "B", "A", "S"]);
    for (const rank of RANKS) {
      const { min, max } = RANK_RANGES[rank];
      expect(rankForLevel(min)).toBe(rank);
      if (max !== null) {
        expect(rankForLevel(max)).toBe(rank);
        expect(rankForLevel(max + 1)).not.toBe(rank);
      }
    }
  });

  it("gives every rank an original title", () => {
    expect(titleForLevel(1)).toBe(RANK_TITLES.E);
    expect(titleForLevel(12)).toBe(RANK_TITLES.D);
    expect(titleForLevel(70)).toBe(RANK_TITLES.S);
    expect(new Set(Object.values(RANK_TITLES)).size).toBe(RANKS.length);
  });

  it("reports the next rank threshold", () => {
    const atNine = rankProgress(9);
    expect(atNine.current).toBe("E");
    expect(atNine.next).toBe("D");
    expect(atNine.xpToNext).toBe(xpToReachLevel(10) - xpToReachLevel(9));

    const top = rankProgress(70);
    expect(top.current).toBe("S");
    expect(top.next).toBeNull();
    expect(top.xpToNext).toBe(0);
  });
});
