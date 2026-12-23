import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-activity-analytics-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type AnalyticsModule = typeof import("./analytics");
type RecordModule = typeof import("./record");
type LoginEventsModule = typeof import("../login-events");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let analytics: AnalyticsModule;
let record: RecordModule;
let loginEvents: LoginEventsModule;
let schema: SchemaModule;
let client: ClientModule;

const DAY_MS = 24 * 60 * 60 * 1000;

function createUser(
  id: string,
  email: string,
  options: { createdAt: Date; verified?: boolean; status?: "active" | "disabled" },
) {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
      role: "member",
      status: options.status ?? "active",
      createdAt: options.createdAt,
      emailVerifiedAt: options.verified ? options.createdAt : null,
    })
    .run();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  analytics = await import("./analytics");
  record = await import("./record");
  loginEvents = await import("../login-events");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetActivityState();
  client.systemDb.delete(schema.activityEvents).run();
  client.systemDb.delete(schema.activityDaily).run();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.userPresence).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  record.resetActivityState();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("DAU/WAU/MAU on IST days", () => {
  it("counts distinct users from activity_daily across IST midnight boundaries", () => {
    const now = Date.parse("2026-12-24T12:00:00Z"); // 17:30 IST Dec 24
    record.recordActivity("u1", "Tasks", "task.created", Date.parse("2026-12-23T18:29:00Z")); // Dec 23 23:59 IST
    record.recordActivity("u2", "Tasks", "task.created", Date.parse("2026-12-23T18:31:00Z")); // Dec 24 00:01 IST
    record.recordActivity("u3", "Tasks", "task.created", now - 7 * DAY_MS); // Dec 17 IST -> outside WAU
    record.recordActivity("u4", "Tasks", "task.created", now - 29 * DAY_MS); // Nov 25 IST -> inside MAU
    record.recordActivity("u5", "Tasks", "task.created", now - 30 * DAY_MS); // Nov 24 IST -> outside MAU
    record.flushActivity(now);

    const result = analytics.getActivityAnalytics(new Date(now));
    expect(result.today).toBe("2026-12-24");
    expect(result.usage).toEqual({ dau: 1, wau: 2, mau: 4 });
  });
});

describe("getActivityAnalytics", () => {
  it("builds signups, verification, sign-ins, areas, device and peak-hour data", () => {
    const now = Date.parse("2026-12-24T12:00:00Z"); // Thu 17:30 IST
    createUser("u1", "jane@example.com", {
      createdAt: new Date("2026-12-23T18:31:00Z"), // Dec 24 IST
      verified: true,
    });
    createUser("u2", "bob@example.com", {
      createdAt: new Date("2026-12-23T18:29:00Z"), // Dec 23 IST
    });
    client.systemDb
      .insert(schema.userPresence)
      .values([
        {
          userId: "u1",
          lastSeenAt: new Date(now - 60_000),
          area: "Money",
          device: "desktop",
          updatedAt: new Date(now),
        },
        {
          userId: "u2",
          lastSeenAt: new Date(now - 30_000),
          area: "Tasks",
          device: "mobile",
          updatedAt: new Date(now),
        },
      ])
      .run();

    record.recordActivity("u1", "Money", "expense.logged", Date.parse("2026-12-23T18:00:00Z")); // Wed 23:30 IST
    record.recordActivity("u2", "Tasks", "task.created", Date.parse("2026-12-23T18:30:00Z")); // Thu 00:00 IST
    record.recordActivity("u1", "Money", "income.logged", Date.parse("2026-12-24T05:00:00Z")); // Thu 10:30 IST
    record.flushActivity(now);

    loginEvents.recordLoginEvent({
      email: "jane@example.com",
      method: "password",
      success: true,
      reason: "ok",
      now: new Date("2026-12-23T18:31:00Z"), // Dec 24 IST
    });
    loginEvents.recordLoginEvent({
      email: "bob@example.com",
      method: "password",
      success: false,
      reason: "wrong_password",
      now: new Date("2026-12-23T18:29:00Z"), // Dec 23 IST
    });

    const result = analytics.getActivityAnalytics(new Date(now));
    expect(result.generatedAt).toBe(new Date(now).toISOString());
    expect(result.usage).toEqual({ dau: 2, wau: 2, mau: 2 });

    expect(result.signupsTrend).toHaveLength(30);
    expect(result.signupsTrend.find((point) => point.date === "2026-12-24")?.count).toBe(1);
    expect(result.signupsTrend.find((point) => point.date === "2026-12-23")?.count).toBe(1);
    expect(result.signupsTrend.reduce((sum, point) => sum + point.count, 0)).toBe(2);

    expect(result.verifiedSplit).toEqual({ verified: 1, unverified: 1, total: 2 });
    expect(result.signInsPerDay).toHaveLength(14);
    expect(result.signInsPerDay.find((point) => point.date === "2026-12-24")).toMatchObject({
      success: 1,
      failed: 0,
    });
    expect(result.signInsPerDay.find((point) => point.date === "2026-12-23")).toMatchObject({
      success: 0,
      failed: 1,
    });

    expect(result.topAreasThisWeek[0]).toEqual({ area: "Money", count: 2 });
    expect(result.topAreasThisWeek[1]).toEqual({ area: "Tasks", count: 1 });
    expect(result.deviceSplit).toEqual({ desktop: 1, mobile: 1, total: 2 });

    expect(result.peakHours.total).toBe(3);
    expect(result.peakHours.max).toBe(1);
    expect(result.peakHours.grid[2][23]).toBe(1); // Wednesday 23:00 IST
    expect(result.peakHours.grid[3][0]).toBe(1); // Thursday 00:00 IST
    expect(result.peakHours.grid[3][10]).toBe(1); // Thursday 10:00 IST

    const currentCohort = result.retention.cohorts.find(
      (cohort) => cohort.cohortStart === "2026-12-21",
    );
    expect(currentCohort?.size).toBe(2);
    expect(currentCohort?.cells[0]).toEqual({ week: 0, active: 2, eligible: 2, pct: 100 });
    expect(currentCohort?.cells[1].pct).toBeNull();
  });

  it("computes weekly retention cohorts from activity_daily days", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    createUser("u1", "cohort@example.com", {
      createdAt: new Date("2026-12-10T06:00:00Z"), // Thu Dec 10 IST -> cohort week Dec 7
    });
    record.recordActivity("u1", "Tasks", "task.created", Date.parse("2026-12-15T06:00:00Z")); // week 1
    record.flushActivity(now);

    const result = analytics.getActivityAnalytics(new Date(now));
    const cohort = result.retention.cohorts.find((row) => row.cohortStart === "2026-12-07");
    expect(cohort?.size).toBe(1);
    expect(cohort?.cells.map((cell) => cell.pct)).toEqual([0, 100, 0, null]);
  });
});

describe("getUserUsage", () => {
  it("sums the last 30 IST days by area and excludes older activity", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    record.recordActivity("u1", "Money", "expense.logged", Date.parse("2026-12-24T10:00:00Z"));
    record.recordActivity("u1", "Tasks", "task.created", Date.parse("2026-12-20T10:00:00Z"));
    record.recordActivity("u1", "Tasks", "task.completed", Date.parse("2026-12-21T10:00:00Z"));
    record.recordActivity("u1", "Learning", "learning.logged", Date.parse("2026-11-20T10:00:00Z"));
    record.flushActivity(now);

    const usage = analytics.getUserUsage("u1", new Date(now));
    expect(usage.from).toBe("2026-11-25");
    expect(usage.to).toBe("2026-12-24");
    expect(usage.total).toBe(3);
    expect(usage.byArea).toEqual([
      { area: "Tasks", count: 2 },
      { area: "Money", count: 1 },
    ]);
  });
});
