import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-errors-record-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RecordModule = typeof import("./record");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let record: RecordModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  record = await import("./record");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetErrorStormControl();
  client.systemDb.delete(schema.appErrorHits).run();
  client.systemDb.delete(schema.appErrors).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function rowFor(fp: string) {
  return client.systemDb
    .select()
    .from(schema.appErrors)
    .where(eq(schema.appErrors.fingerprint, fp))
    .get();
}

function hitCount(errorId: string): number {
  return client.systemDb
    .select()
    .from(schema.appErrorHits)
    .where(eq(schema.appErrorHits.errorId, errorId))
    .all().length;
}

describe("recordError grouping", () => {
  it("upserts by fingerprint, redacts text and tracks distinct affected users", () => {
    const t0 = new Date("2026-12-23T10:00:00Z");
    const t1 = new Date("2026-12-23T10:00:30Z");
    const error = new Error(
      "Failed for jane@example.com on card 4111111111111111 amount ₹1,200",
    );
    error.stack = "Error: boom\n    at handler (/app/route.ts:42:7)";

    const first = record.recordError({
      source: "route",
      error,
      userId: "user-a",
      route: "/api/test?token=secret",
      now: t0,
    });
    expect(first.recorded).toBe(true);
    expect(first.mode).toBe("full");
    expect(first.errorId).toBeTruthy();

    const stored = rowFor(first.fingerprint);
    expect(stored).toMatchObject({
      source: "route",
      name: "Error",
      count: 1,
      affectedUsers: 1,
      status: "open",
      firstSeen: t0,
      lastSeen: t0,
    });
    expect(stored?.messageRedacted).not.toContain("jane@example.com");
    expect(stored?.messageRedacted).not.toContain("4111111111111111");
    expect(stored?.messageRedacted).not.toContain("1,200");
    expect(stored?.stackRedacted).toContain("Route: /api/test");
    expect(stored?.stackRedacted).not.toContain("token=secret");
    expect(hitCount(first.errorId!)).toBe(1);

    // Same message with different numbers and same user groups together.
    const secondError = new Error(
      "Failed for jane@example.com on card 4111111111111111 amount ₹1,200",
    );
    secondError.stack = "Error: boom\n    at handler (/app/route.ts:42:7)";
    const second = record.recordError({
      source: "route",
      error: secondError,
      userId: "user-a",
      route: "/api/test",
      now: t1,
    });
    expect(second.errorId).toBe(first.errorId);
    let row = rowFor(first.fingerprint);
    expect(row?.count).toBe(2);
    expect(row?.affectedUsers).toBe(1);
    expect(row?.lastSeen).toEqual(t1);
    expect(row?.firstSeen).toEqual(t0);

    const third = record.recordError({
      source: "route",
      error,
      userId: "user-b",
      route: "/api/test",
      now: t1,
    });
    expect(third.errorId).toBe(first.errorId);
    row = rowFor(first.fingerprint);
    expect(row?.count).toBe(3);
    expect(row?.affectedUsers).toBe(2);
    expect(hitCount(first.errorId!)).toBe(3);
  });

  it("reopens a resolved error on recurrence and keeps it marked regressed", () => {
    const error = new Error("Background sync failed");
    const first = record.recordError({
      source: "job",
      error,
      route: "calendar-sync",
      now: new Date("2026-12-23T10:00:00Z"),
    });
    const resolvedAt = new Date("2026-12-23T10:05:00Z");
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt })
      .where(eq(schema.appErrors.id, first.errorId!))
      .run();

    const again = record.recordError({
      source: "job",
      error,
      route: "calendar-sync",
      now: new Date("2026-12-23T10:10:00Z"),
    });
    expect(again.errorId).toBe(first.errorId);
    const row = rowFor(first.fingerprint);
    expect(row?.status).toBe("open");
    expect(row?.resolvedAt).toEqual(resolvedAt);
    expect(record.isRegressed(row!)).toBe(true);
    expect(row?.count).toBe(2);
  });

  it("caps stored hits at 200 per error while count keeps rising", () => {
    const error = new Error("Repeated failure");
    let firstId: string | null = null;
    for (let index = 0; index < 205; index += 1) {
      record.resetErrorStormControl();
      const result = record.recordError({
        source: "route",
        error,
        userId: index === 0 ? "user-a" : null,
        now: new Date("2026-12-23T10:00:00Z"),
      });
      firstId ??= result.errorId;
      expect(result.errorId).toBe(firstId);
    }
    const row = rowFor(record.recordError({
      source: "route",
      error,
      now: new Date("2026-12-23T10:00:00Z"),
    }).fingerprint);
    expect(row?.count).toBe(206);
    expect(hitCount(firstId!)).toBe(record.ERROR_HITS_CAP);
    expect(row?.affectedUsers).toBe(1);
  });
});

describe("storm control", () => {
  it("allows 50 full writes per minute, then counts only known errors and drops new keys", () => {
    const now = new Date("2026-12-23T10:00:00Z");
    const created: string[] = [];
    for (let index = 0; index < record.ERROR_STORM_LIMIT; index += 1) {
      const result = record.recordError({
        source: "route",
        error: new Error(`storm error ${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}`),
        now,
      });
      expect(result.mode).toBe("full");
      created.push(result.errorId!);
    }
    expect(client.systemDb.select().from(schema.appErrors).all()).toHaveLength(50);

    const known = record.recordError({
      source: "route",
      error: new Error("storm error AA"),
      now,
    });
    expect(known.mode).toBe("count");
    expect(known.errorId).toBe(created[0]);
    const knownRow = client.systemDb
      .select()
      .from(schema.appErrors)
      .where(eq(schema.appErrors.id, created[0]))
      .get();
    expect(knownRow?.count).toBe(2);
    expect(hitCount(created[0])).toBe(1);
    expect(knownRow?.lastSeen).toEqual(now);

    const dropped = record.recordError({
      source: "route",
      error: new Error("brand new storm error"),
      now,
    });
    expect(dropped.mode).toBe("dropped");
    expect(dropped.recorded).toBe(false);
    expect(client.systemDb.select().from(schema.appErrors).all()).toHaveLength(50);

    const nextMinute = record.recordError({
      source: "route",
      error: new Error("brand new storm error"),
      now: new Date(now.getTime() + 60_000),
    });
    expect(nextMinute.mode).toBe("full");
    expect(nextMinute.recorded).toBe(true);
  });

  it("never throws even when describing the error throws", () => {
    const hostile = {
      get message(): string {
        throw new Error("getter exploded");
      },
    };
    expect(() =>
      record.recordError({ source: "route", error: hostile }),
    ).not.toThrow();
    expect(record.recordError({ source: "bogus" as never, error: new Error("x") })).toMatchObject({
      ok: false,
      recorded: false,
      mode: "invalid",
    });
  });
});

describe("purgeResolvedErrorsBefore", () => {
  it("deletes only old resolved errors and their hits", () => {
    const now = new Date("2026-12-23T10:00:00Z");
    const oldResolved = record.recordError({
      source: "route",
      error: new Error("old resolved"),
      userId: "u1",
      now,
    });
    const recentResolved = record.recordError({
      source: "route",
      error: new Error("recent resolved"),
      now,
    });
    const oldOpen = record.recordError({
      source: "route",
      error: new Error("old open"),
      now,
    });
    const oldIgnored = record.recordError({
      source: "route",
      error: new Error("old ignored"),
      now,
    });
    const oldTime = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt: oldTime })
      .where(eq(schema.appErrors.id, oldResolved.errorId!))
      .run();
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000) })
      .where(eq(schema.appErrors.id, recentResolved.errorId!))
      .run();
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "ignored", resolvedAt: null })
      .where(eq(schema.appErrors.id, oldIgnored.errorId!))
      .run();
    void oldOpen;

    const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    expect(record.purgeResolvedErrorsBefore(cutoff)).toBe(1);
    const remaining = client.systemDb.select().from(schema.appErrors).all();
    expect(remaining.map((row) => row.messageRedacted).sort()).toEqual(
      ["old ignored", "old open", "recent resolved"].sort(),
    );
    expect(
      client.systemDb
        .select()
        .from(schema.appErrorHits)
        .where(eq(schema.appErrorHits.errorId, oldResolved.errorId!))
        .all(),
    ).toHaveLength(0);
    expect(
      client.systemDb
        .select()
        .from(schema.appErrors)
        .where(and(eq(schema.appErrors.id, oldResolved.errorId!)))
        .get(),
    ).toBeUndefined();
  });
});
