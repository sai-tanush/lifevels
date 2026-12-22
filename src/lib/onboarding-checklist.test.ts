import { describe, expect, it } from "vitest";
import {
  CHECKLIST_STEP_XP,
  CHECKLIST_BONUS_XP,
  checklistProgress,
  checklistXpSourceId,
  computeOnboardingChecklist,
  requiredChecklistItems,
  type OnboardingChecklistFacts,
} from "./onboarding-checklist";

function facts(overrides: Partial<OnboardingChecklistFacts> = {}): OnboardingChecklistFacts {
  return {
    year: 2027,
    theme: "",
    yearlyGoals: 0,
    nonSeededTrackers: 0,
    budgets: 0,
    accounts: 0,
    expenses: 0,
    workoutsOrTrackerEntries: 0,
    completedTasks: 0,
    calendarConnected: false,
    hunterName: null,
    hunterEnabled: true,
    ...overrides,
  };
}

describe("onboarding checklist", () => {
  it("has nine required items and one optional Calendar item", () => {
    const items = computeOnboardingChecklist(facts());
    expect(items).toHaveLength(10);
    const required = requiredChecklistItems(items);
    expect(required).toHaveLength(9);
    expect(required.map((item) => item.key)).toEqual([
      "theme",
      "goal",
      "tracker",
      "budget",
      "account",
      "expense",
      "activity",
      "task",
      "hunter",
    ]);
    expect(items.find((item) => item.key === "calendar")?.optional).toBe(true);
    expect(items.find((item) => item.key === "theme")?.label).toBe("Set your 2027 theme");
    expect(items.every((item) => !item.done)).toBe(true);
  });

  it("computes completion from real planner facts", () => {
    const items = computeOnboardingChecklist(
      facts({
        theme: "A calmer year",
        yearlyGoals: 1,
        nonSeededTrackers: 2,
        budgets: 1,
        accounts: 1,
        expenses: 1,
        workoutsOrTrackerEntries: 1,
        completedTasks: 1,
        hunterName: "Aarav",
      }),
    );
    expect(items.every((item) => item.done)).toBe(false); // optional calendar still open
    const progress = checklistProgress(items);
    expect(progress).toEqual({ done: 9, total: 9, complete: true });
  });

  it("does not count a default Hunter name as named", () => {
    const items = computeOnboardingChecklist(facts({ hunterName: "Hunter" }));
    expect(items.find((item) => item.key === "hunter")?.done).toBe(false);
    expect(
      computeOnboardingChecklist(facts({ hunterName: "Meera" })).find(
        (item) => item.key === "hunter",
      )?.done,
    ).toBe(true);
  });

  it("keeps the optional Calendar step from blocking completion", () => {
    const base = facts({
      theme: "Theme",
      yearlyGoals: 1,
      nonSeededTrackers: 1,
      budgets: 1,
      accounts: 1,
      expenses: 1,
      workoutsOrTrackerEntries: 1,
      completedTasks: 1,
      hunterName: "Meera",
    });
    expect(checklistProgress(computeOnboardingChecklist(base)).complete).toBe(true);
    expect(checklistProgress(computeOnboardingChecklist({ ...base, calendarConnected: true }))).toEqual(
      { done: 9, total: 9, complete: true },
    );
  });

  it("exposes stable XP constants and source ids", () => {
    expect(CHECKLIST_STEP_XP).toBe(25);
    expect(CHECKLIST_BONUS_XP).toBe(100);
    expect(checklistXpSourceId("theme")).toBe("onboarding:theme");
  });
});
