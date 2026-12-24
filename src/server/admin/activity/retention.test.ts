import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-activity-retention-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RetentionModule = typeof import("../retention");
type RecordModule = typeof import("./record");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let retention: RetentionModule;
let record: RecordModule;
let schema: SchemaModule;
let client: ClientModule;

const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  retention = await import("../retention");
  record = await import("./record");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetActivityState();
  client.systemDb.delete(schema.activityEvents).run();
  client.systemDb.delete(schema.activityDaily).run();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.userPresence).run();
});

afterAll(() => {
  record.resetActivityState();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin retention job activity extension", () => {
  it("purges activity metadata older than 90 days alongside login and presence data", () => {
    expect(retention.ACTIVITY_EVENT_RETENTION_DAYS).toBe(90);
    const now = Date.parse("2026-12-23T12:00:00Z");
    record.recordActivity("u-old", "Tasks", "task.created", now - 91 * DAY_MS);
    record.recordActivity("u-new", "Money", "expense.logged", now - 10 * DAY_MS);
    record.flushActivity(now);

    const result = retention.purgeAdminRetention(new Date(now));
    expect(result.activityEvents).toBe(1);
    expect(result.activityDaily).toBe(1);
    const remainingEvents = client.systemDb.select().from(schema.activityEvents).all();
    expect(remainingEvents.map((row) => row.userId)).toEqual(["u-new"]);
    const remainingDaily = client.systemDb.select().from(schema.activityDaily).all();
    expect(remainingDaily.map((row) => row.userId)).toEqual(["u-new"]);
  });
});
