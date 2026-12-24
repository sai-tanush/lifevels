import { describe, expect, it } from "vitest";
import {
  TOUR_DEFINITIONS,
  canAutoStartTour,
  isTourId,
  nextTourInQueue,
  parseTourQueue,
  tourForPath,
  tourSeenKey,
} from "./tours";
import { TOUR_IDS } from "./onboarding";

describe("guided tours", () => {
  it("defines 3–5 steps with real data-tour targets for every tour", () => {
    for (const id of TOUR_IDS) {
      const tour = TOUR_DEFINITIONS[id];
      expect(tour.id).toBe(id);
      expect(tour.steps.length).toBeGreaterThanOrEqual(3);
      expect(tour.steps.length).toBeLessThanOrEqual(5);
      for (const step of tour.steps) {
        expect(step.target).toMatch(/^[a-z0-9-]+$/);
        expect(step.title.length).toBeGreaterThan(3);
        expect(step.description.length).toBeGreaterThan(3);
      }
      const targets = new Set(tour.steps.map((step) => step.target));
      expect(targets.size).toBe(tour.steps.length);
    }
  });

  it("tracks seen flags per tour id", () => {
    expect(tourSeenKey("dashboard")).toBe("tour.dashboard.seen");
    expect(tourSeenKey("gym")).toBe("tour.gym.seen");
  });

  it("only auto-starts unseen tours after the wizard, never during it", () => {
    expect(
      canAutoStartTour({ seen: false, status: "completed", shouldShowWelcome: false }),
    ).toBe(true);
    expect(
      canAutoStartTour({ seen: false, status: "skipped", shouldShowWelcome: false }),
    ).toBe(false);
    expect(
      canAutoStartTour({ seen: true, status: "completed", shouldShowWelcome: false }),
    ).toBe(false);
    expect(
      canAutoStartTour({ seen: false, status: "pending", shouldShowWelcome: true }),
    ).toBe(false);
    expect(
      canAutoStartTour({ seen: false, status: "in_progress", shouldShowWelcome: true }),
    ).toBe(false);
    expect(
      canAutoStartTour({ seen: false, status: "completed", shouldShowWelcome: true }),
    ).toBe(false);
    // Existing planners with no explicit terminal status never get auto tours.
    expect(
      canAutoStartTour({ seen: false, status: null, shouldShowWelcome: false }),
    ).toBe(false);
  });

  it("stops auto tours after onboarding finishes in the session and after one per day", () => {
    expect(
      canAutoStartTour({
        seen: false,
        status: "completed",
        shouldShowWelcome: false,
        onboardingInSession: true,
      }),
    ).toBe(false);
    expect(
      canAutoStartTour({
        seen: false,
        status: "completed",
        shouldShowWelcome: false,
        lastAutoDay: "2026-12-24",
        today: "2026-12-24",
      }),
    ).toBe(false);
    expect(
      canAutoStartTour({
        seen: false,
        status: "completed",
        shouldShowWelcome: false,
        lastAutoDay: "2026-12-23",
        today: "2026-12-24",
      }),
    ).toBe(true);
    expect(
      canAutoStartTour({
        seen: false,
        status: "completed",
        shouldShowWelcome: false,
        lastAutoDay: null,
        today: "2026-12-24",
      }),
    ).toBe(true);
  });

  it("maps routes and tour ids", () => {
    expect(isTourId("dashboard")).toBe(true);
    expect(isTourId("nope")).toBe(false);
    expect(tourForPath("/daily/2026-12-22")).toBe("daily");
    expect(tourForPath("/goals/abc")).toBe("goals");
    expect(tourForPath("/finance/accounts")).toBeNull();
    expect(tourForPath("/settings")).toBeNull();
  });

  it("parses and advances replay-all queues", () => {
    expect(parseTourQueue('["dashboard","nope","gym"]')).toEqual(["dashboard", "gym"]);
    expect(parseTourQueue("not json")).toEqual([]);
    expect(nextTourInQueue(["dashboard", "daily", "gym"], "dashboard")).toBe("daily");
    expect(nextTourInQueue(["dashboard", "daily", "gym"], "gym")).toBeNull();
    expect(nextTourInQueue([], "dashboard")).toBeNull();
  });
});
