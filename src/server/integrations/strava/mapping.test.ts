import { describe, expect, it } from "vitest";
import { formatSportName, mapStravaActivity, trackerMatchKey } from "./mapping";

describe("Strava activity mapping", () => {
  it("maps runs, walks and rides to cardio with the matching exercise", () => {
    expect(mapStravaActivity({ rawType: "Run" })).toMatchObject({
      kind: "cardio",
      workoutType: "cardio",
      exerciseName: "Running",
      stat: "END",
    });
    expect(mapStravaActivity({ rawType: "TrailRun" }).exerciseName).toBe("Running");
    expect(mapStravaActivity({ rawType: "Walk" }).exerciseName).toBe("Walking");
    expect(mapStravaActivity({ rawType: "Ride" }).exerciseName).toBe("Cycling");
    expect(mapStravaActivity({ rawType: "Swim" }).exerciseName).toBe("Swimming");
    expect(mapStravaActivity({ rawType: "Hike" }).exerciseName).toBe("Hiking");
    expect(mapStravaActivity({ rawType: "Elliptical" })).toMatchObject({
      kind: "cardio",
      exerciseName: "Cardio",
    });
  });

  it("maps weight training and yoga to strength and mobility", () => {
    expect(mapStravaActivity({ rawType: "WeightTraining" })).toMatchObject({
      kind: "strength",
      workoutType: "strength",
      exerciseName: "Strength Training",
      stat: "STR",
    });
    expect(mapStravaActivity({ rawType: "Workout" }).kind).toBe("strength");
    expect(mapStravaActivity({ rawType: "Crossfit" }).kind).toBe("strength");
    expect(mapStravaActivity({ rawType: "Yoga" })).toMatchObject({
      kind: "mobility",
      workoutType: "mobility",
      exerciseName: "Yoga",
      stat: "VIT",
    });
  });

  it("maps racket and ball sports to a sport with a tracker-friendly name", () => {
    expect(mapStravaActivity({ rawType: "Badminton" })).toMatchObject({
      kind: "sport",
      workoutType: "sport",
      sportName: "Badminton",
      exerciseName: "Badminton",
      stat: "AGI",
    });
    expect(mapStravaActivity({ rawType: "TableTennis" }).sportName).toBe("Table Tennis");
    expect(mapStravaActivity({ rawType: "Tennis" }).kind).toBe("sport");
  });

  it("formats sport names and tracker keys case-insensitively", () => {
    expect(formatSportName("tableTennis")).toBe("Table Tennis");
    expect(formatSportName("badminton")).toBe("Badminton");
    expect(trackerMatchKey("Table Tennis")).toBe(trackerMatchKey("TableTennis"));
    expect(trackerMatchKey("Badminton")).toBe(trackerMatchKey(" badminton "));
  });
});
