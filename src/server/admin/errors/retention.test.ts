import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-errors-retention-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RetentionModule = typeof import("@/server/admin/retention");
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
  retention = await import("@/server/admin/retention");
  record = await import("./record");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetErrorStormControl();
  client.systemDb.delete(schema.appErrorHits).run();
  client.systemDb.delete(schema.appErrors).run();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.adminAudit).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin retention includes resolved errors", () => {
  it("purges resolved errors older than 30 days and keeps open/recent ones", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const oldResolved = record.recordError({ source: "route", error: new Error("old resolved"), now });
    const recentResolved = record.recordError({
      source: "route",
      error: new Error("recent resolved"),
      now,
    });
    const open = record.recordError({ source: "route", error: new Error("still open"), now });
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt: new Date(now.getTime() - 31 * DAY_MS) })
      .where(eq(schema.appErrors.id, oldResolved.errorId!))
      .run();
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt: new Date(now.getTime() - 29 * DAY_MS) })
      .where(eq(schema.appErrors.id, recentResolved.errorId!))
      .run();

    expect(retention.RESOLVED_ERROR_RETENTION_DAYS).toBe(30);
    const result = retention.purgeAdminRetention(now);
    expect(result.errors).toBe(1);

    const remaining = client.systemDb
      .select()
      .from(schema.appErrors)
      .all()
      .map((row) => row.messageRedacted)
      .sort();
    expect(remaining).toEqual(["recent resolved", "still open"]);
    expect(open.errorId).toBeTruthy();
  });
});
