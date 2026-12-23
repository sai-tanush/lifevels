import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-activity-record-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RecordModule = typeof import("./record");
type CatalogModule = typeof import("./catalog");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let record: RecordModule;
let catalog: CatalogModule;
let schema: SchemaModule;
let client: ClientModule;

const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  record = await import("./record");
  catalog = await import("./catalog");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetActivityState();
  client.systemDb.delete(schema.activityEvents).run();
  client.systemDb.delete(schema.activityDaily).run();
});

afterAll(() => {
  record.resetActivityState();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("activity buffering", () => {
  it("buffers events in memory and flushes them with IST daily upserts on demand", () => {
    const at = Date.parse("2026-12-23T10:00:00Z"); // 15:30 IST
    expect(record.recordActivity("u1", "Tasks", "task.created", at)).toBe(true);
    expect(record.pendingActivityCount()).toBe(1);
    expect(client.systemDb.select().from(schema.activityEvents).all()).toHaveLength(0);
    expect(client.systemDb.select().from(schema.activityDaily).all()).toHaveLength(0);

    expect(record.flushActivity(at + 5_000)).toBe(1);
    expect(record.pendingActivityCount()).toBe(0);
    const events = client.systemDb.select().from(schema.activityEvents).all();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      userId: "u1",
      area: "Tasks",
      action: "task.created",
    });
    expect(events[0].createdAt.getTime()).toBe(at);
    const daily = client.systemDb.select().from(schema.activityDaily).all();
    expect(daily).toHaveLength(1);
    expect(daily[0]).toMatchObject({ userId: "u1", day: "2026-12-23", area: "Tasks", count: 1 });
  });

  it("flushes immediately when the 200-event buffer fills", () => {
    const at = Date.parse("2026-12-23T10:00:00Z");
    for (let index = 0; index < record.ACTIVITY_BUFFER_LIMIT; index += 1) {
      expect(record.recordActivity("u1", "Gym", "gym.logged", at + index)).toBe(true);
    }
    expect(record.pendingActivityCount()).toBe(0);
    expect(client.systemDb.select().from(schema.activityEvents).all()).toHaveLength(200);
    const daily = client.systemDb.select().from(schema.activityDaily).all();
    expect(daily).toHaveLength(1);
    expect(daily[0].count).toBe(200);
    expect(record.ACTIVITY_FLUSH_INTERVAL_MS).toBe(5_000);
  });

  it("upserts daily counts across flushes and splits days on IST midnight", () => {
    const beforeMidnight = Date.parse("2026-12-23T18:29:00Z"); // 23:59 IST Dec 23
    const afterMidnight = Date.parse("2026-12-23T18:31:00Z"); // 00:01 IST Dec 24
    record.recordActivity("u1", "Money", "expense.logged", beforeMidnight);
    record.recordActivity("u1", "Money", "expense.logged", beforeMidnight + 1_000);
    record.recordActivity("u1", "Money", "expense.logged", afterMidnight);
    expect(record.flushActivity()).toBe(3);

    const daily = client.systemDb
      .select()
      .from(schema.activityDaily)
      .all()
      .map((row) => ({ day: row.day, area: row.area, count: row.count }))
      .sort((a, b) => a.day.localeCompare(b.day));
    expect(daily).toEqual([
      { day: "2026-12-23", area: "Money", count: 2 },
      { day: "2026-12-24", area: "Money", count: 1 },
    ]);

    record.recordActivity("u1", "Money", "income.logged", afterMidnight + 1_000);
    expect(record.flushActivity()).toBe(1);
    const updated = client.systemDb
      .select()
      .from(schema.activityDaily)
      .all()
      .find((row) => row.day === "2026-12-24");
    expect(updated?.count).toBe(2);
  });
});

describe("closed-enum and page-view guards", () => {
  it("rejects unknown actions, unknown areas and empty users", () => {
    const at = Date.now();
    expect(catalog.ACTIVITY_ACTIONS).toContain("expense.logged");
    expect(catalog.ACTIVITY_ACTIONS).toContain("page.view");
    expect(record.recordActivity("u1", "Tasks", "task.created; drop table", at)).toBe(false);
    expect(record.recordActivity("u1", "Tasks", "made.up.action", at)).toBe(false);
    expect(record.recordActivity("u1", "Not an area", "task.created", at)).toBe(false);
    expect(record.recordActivity("   ", "Tasks", "task.created", at)).toBe(false);
    expect(record.recordActivity("u1", "Tasks", "task.created", Number.NaN)).toBe(false);
    expect(record.pendingActivityCount()).toBe(0);
  });

  it("records one page.view per area change, not per request", () => {
    const at = Date.parse("2026-12-23T10:00:00Z");
    expect(record.recordPageView("u1", "Tasks", at)).toBe(true);
    expect(record.recordPageView("u1", "Tasks", at + 1_000)).toBe(false);
    expect(record.recordPageView("u1", "Money", at + 2_000)).toBe(true);
    expect(record.recordPageView("u1", "Tasks", at + 3_000)).toBe(true);
    expect(record.recordPageView("u1", "Nope", at + 4_000)).toBe(false);
    record.flushActivity(at + 5_000);
    const rows = client.systemDb
      .select()
      .from(schema.activityEvents)
      .all()
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    expect(rows.map((row) => [row.area, row.action])).toEqual([
      ["Tasks", "page.view"],
      ["Money", "page.view"],
      ["Tasks", "page.view"],
    ]);
  });

  it("withActivity returns the action result and never records when there is no user", async () => {
    const value = await record.withActivity("task.created", async () => 42);
    expect(value).toBe(42);
    expect(record.pendingActivityCount()).toBe(0);
    await expect(
      record.withActivity("task.created", async () => {
        throw new Error("action failed");
      }),
    ).rejects.toThrow("action failed");
    expect(record.pendingActivityCount()).toBe(0);
  });
});

describe("activity retention", () => {
  it("purges events and daily rollups older than 90 days", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");
    const old = now - 91 * DAY_MS;
    const recent = now - 2 * DAY_MS;
    record.recordActivity("u1", "Tasks", "task.created", old);
    record.recordActivity("u2", "Money", "expense.logged", recent);
    record.flushActivity(now);

    const purged = record.purgeActivityBefore(new Date(now - 90 * DAY_MS));
    expect(purged.events).toBe(1);
    expect(purged.daily).toBe(1);
    const remainingEvents = client.systemDb.select().from(schema.activityEvents).all();
    expect(remainingEvents).toHaveLength(1);
    expect(remainingEvents[0].userId).toBe("u2");
    const remainingDaily = client.systemDb.select().from(schema.activityDaily).all();
    expect(remainingDaily).toHaveLength(1);
    expect(remainingDaily[0].userId).toBe("u2");
  });
});
