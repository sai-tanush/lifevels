import { describe, expect, it } from "vitest";
import {
  CHANGELOG,
  CHANGELOG_VERSION,
  latestChangelogItems,
  shouldShowWhatsNew,
} from "./changelog";

describe("what's new changelog", () => {
  it("has a version and 3–5 short entries per release", () => {
    expect(CHANGELOG_VERSION.length).toBeGreaterThan(0);
    for (const release of CHANGELOG) {
      expect(release.version).toBeTruthy();
      expect(release.items.length).toBeGreaterThanOrEqual(3);
      expect(release.items.length).toBeLessThanOrEqual(5);
    }
  });

  it("first release covers accounts, sign-in, Strava, imports and screen time", () => {
    const text = latestChangelogItems().join(" ").toLowerCase();
    expect(text).toContain("account");
    expect(text).toContain("investment");
    expect(text).toContain("sign-in");
    expect(text).toContain("strava");
    expect(text).toContain("import");
    expect(text).toContain("screen time");
  });

  it("shows once only after onboarding is completed or skipped", () => {
    expect(shouldShowWhatsNew({ seenVersion: null, onboardingStatus: "completed" })).toBe(true);
    expect(shouldShowWhatsNew({ seenVersion: "old", onboardingStatus: "completed" })).toBe(true);
    expect(shouldShowWhatsNew({ seenVersion: null, onboardingStatus: "skipped" })).toBe(true);
    expect(
      shouldShowWhatsNew({ seenVersion: CHANGELOG_VERSION, onboardingStatus: "completed" }),
    ).toBe(false);
    expect(
      shouldShowWhatsNew({ seenVersion: CHANGELOG_VERSION, onboardingStatus: "skipped" }),
    ).toBe(false);
    expect(shouldShowWhatsNew({ seenVersion: null, onboardingStatus: null })).toBe(false);
    expect(shouldShowWhatsNew({ seenVersion: null, onboardingStatus: "pending" })).toBe(false);
    expect(shouldShowWhatsNew({ seenVersion: null, onboardingStatus: "in_progress" })).toBe(false);
  });
});
