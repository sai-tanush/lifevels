import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-errors-queries-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RecordModule = typeof import("./record");
type QueriesModule = typeof import("./queries");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let record: RecordModule;
let queries: QueriesModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  record = await import("./record");
  queries = await import("./queries");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetErrorStormControl();
  client.systemDb.delete(schema.appErrorHits).run();
  client.systemDb.delete(schema.appErrors).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createUser(id: string, email: string) {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
      role: "member",
      status: "active",
      emailVerifiedAt: new Date(),
    })
    .run();
}

describe("admin error queries", () => {
  it("filters grouped errors by status, source and range, newest first", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const a = record.recordError({
      source: "route",
      error: new Error("route error"),
      now: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    });
    const b = record.recordError({
      source: "client",
      error: new Error("client error"),
      now: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
    });
    const c = record.recordError({
      source: "job",
      error: new Error("job error"),
      now: new Date(now.getTime() - 3 * 60 * 60 * 1000),
    });
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt: now })
      .where(eq(schema.appErrors.id, a.errorId!))
      .run();

    expect(queries.listAdminErrors({ now }).map((row) => row.id)).toEqual([
      a.errorId,
      c.errorId,
      b.errorId,
    ]);
    expect(queries.listAdminErrors({ now, status: "resolved" }).map((row) => row.id)).toEqual([
      a.errorId,
    ]);
    expect(queries.listAdminErrors({ now, source: "client" }).map((row) => row.id)).toEqual([
      b.errorId,
    ]);
    expect(queries.listAdminErrors({ now, range: "24h" }).map((row) => row.id)).toEqual([
      a.errorId,
      c.errorId,
    ]);
    expect(queries.listAdminErrors({ now, range: "7d" }).map((row) => row.id)).toEqual([
      a.errorId,
      c.errorId,
    ]);
    expect(queries.listAdminErrors({ now, source: "bogus", status: "bogus", range: "bogus" })).toHaveLength(3);
    expect(new Set(queries.listAdminErrors({ now }).map((row) => row.id).slice(0, 3))).toEqual(
      new Set([a.errorId, b.errorId, c.errorId]),
    );
    expect(b.errorId).toBeTruthy();
  });

  it("returns masked affected users and a 24-hour hourly sparkline", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    createUser("user-1", "jane.doe@example.com");
    createUser("user-2", "bob@example.com");

    let id = "";
    for (let index = 0; index < 4; index += 1) {
      record.resetErrorStormControl();
      const result = record.recordError({
        source: "client",
        error: {
          name: "TypeError",
          message: "Chart failed for jane.doe@example.com",
          stack: "TypeError: x\n    at Chart (/app/chart.tsx:10:2)",
        },
        userId: index < 2 ? "user-1" : "user-2",
        route: "/analytics",
        now: new Date(now.getTime() - (index === 0 ? 90 * 60 * 1000 : 1000)),
      });
      id = result.errorId ?? id;
    }

    const detail = queries.getAdminErrorDetail(id, now);
    expect(detail).not.toBeNull();
    expect(detail?.error).toMatchObject({
      source: "client",
      name: "TypeError",
      count: 4,
      affectedUsers: 2,
      regressed: false,
    });
    expect(detail?.error.messageRedacted).not.toContain("jane.doe@example.com");
    expect(detail?.affectedUsers).toEqual([
      { userId: "user-1", maskedEmail: "j***@example.com" },
      { userId: "user-2", maskedEmail: "b***@example.com" },
    ]);
    expect(detail?.sparkline).toHaveLength(queries.ERROR_SPARKLINE_HOURS);
    expect(detail?.sparkedCount).toBe(4);
    expect(detail?.hitsRecorded).toBe(4);
    expect(detail?.sparkline[23]?.count).toBe(3);
    expect(detail?.sparkline[22]?.count).toBe(1);
  });

  it("marks a resolved error that recurs as regressed and counts status totals", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const error = new Error("Regression test");
    const first = record.recordError({ source: "route", error, now });
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt: new Date(now.getTime() - 60_000) })
      .where(eq(schema.appErrors.id, first.errorId!))
      .run();
    record.recordError({ source: "route", error, now: new Date(now.getTime() + 1000) });

    const detail = queries.getAdminErrorDetail(first.errorId!, new Date(now.getTime() + 2000));
    expect(detail?.error.status).toBe("open");
    expect(detail?.error.regressed).toBe(true);
    expect(queries.countAdminErrors()).toEqual({ open: 1, resolved: 0, ignored: 0, total: 1 });
  });
});
