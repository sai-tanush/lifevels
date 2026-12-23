import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-activity-feed-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type FeedModule = typeof import("./feed");
type RecordModule = typeof import("./record");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let feed: FeedModule;
let record: RecordModule;
let schema: SchemaModule;
let client: ClientModule;

function createUser(id: string, email: string, role: "member" | "owner" = "member", at?: Date) {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
      role,
      status: "active",
      createdAt: at ?? new Date("2026-12-01T00:00:00Z"),
    })
    .run();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  feed = await import("./feed");
  record = await import("./record");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetActivityState();
  client.systemDb.delete(schema.activityEvents).run();
  client.systemDb.delete(schema.activityDaily).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  record.resetActivityState();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("getActivityFeed", () => {
  it("returns masked metadata rows with safe phrases and flushes pending events", () => {
    const base = Date.parse("2026-12-23T10:00:00Z");
    createUser("u1", "jane@example.com");
    createUser("u2", "owner@example.com", "owner");
    record.recordActivity("u1", "Money", "expense.logged", base);
    record.recordActivity("u1", "Money", "page.view", base + 1_000);
    record.recordActivity("u2", "Tasks", "task.created", base + 2_000);

    const page = feed.getActivityFeed();
    expect(page.rows).toHaveLength(3);
    expect(page.nextCursor).toBeNull();
    expect(page.rows[0]).toMatchObject({
      userId: "u2",
      role: "owner",
      maskedEmail: "o***@example.com",
      area: "Tasks",
      action: "task.created",
      phrase: "created a task",
    });
    expect(page.rows[1]).toMatchObject({
      role: "member",
      maskedEmail: "j***@example.com",
      area: "Money",
      action: "page.view",
      phrase: "opened Money",
    });
    expect(page.rows[2].phrase).toBe("logged an expense");
    expect(Object.keys(page.rows[0]).sort()).toEqual([
      "action",
      "area",
      "createdAt",
      "id",
      "maskedEmail",
      "phrase",
      "role",
      "userId",
    ]);
    const serialized = JSON.stringify(page);
    expect(serialized).not.toContain("jane@example.com");
    expect(serialized).not.toContain("owner@example.com");
  });

  it("filters by user, area and action", () => {
    const base = Date.parse("2026-12-23T10:00:00Z");
    createUser("u1", "jane@example.com");
    createUser("u2", "bob@example.com");
    record.recordActivity("u1", "Money", "expense.logged", base);
    record.recordActivity("u1", "Tasks", "task.created", base + 1_000);
    record.recordActivity("u2", "Tasks", "task.created", base + 2_000);
    record.flushActivity(base + 3_000);

    expect(feed.getActivityFeed({ userId: "u2" }).rows.map((row) => row.userId)).toEqual(["u2"]);
    expect(feed.getActivityFeed({ area: "Money" }).rows.map((row) => row.area)).toEqual(["Money"]);
    expect(
      feed.getActivityFeed({ action: "task.created" }).rows.map((row) => row.action),
    ).toEqual(["task.created", "task.created"]);
    expect(
      feed
        .getActivityFeed({ userId: "u1", area: "Tasks", action: "task.created" })
        .rows.map((row) => row.userId),
    ).toEqual(["u1"]);
    // Unknown filters are ignored rather than widening to arbitrary queries.
    expect(feed.getActivityFeed({ area: "Not real", action: "nope" }).rows).toHaveLength(3);
  });

  it("paginates with a stable cursor", () => {
    const base = Date.parse("2026-12-23T10:00:00Z");
    createUser("u1", "jane@example.com");
    for (let index = 0; index < 12; index += 1) {
      record.recordActivity("u1", "Tasks", "task.created", base + index * 1_000);
    }
    record.flushActivity(base + 20_000);

    const first = feed.getActivityFeed({ limit: 5 });
    expect(first.rows).toHaveLength(5);
    expect(first.rows[0].createdAt).toBe(new Date(base + 11_000).toISOString());
    expect(first.nextCursor).toBeTruthy();

    const second = feed.getActivityFeed({ limit: 5, cursor: first.nextCursor });
    expect(second.rows).toHaveLength(5);
    expect(second.rows[0].createdAt).toBe(new Date(base + 6_000).toISOString());
    expect(second.rows.some((row) => first.rows.some((prev) => prev.id === row.id))).toBe(false);
    expect(second.nextCursor).toBeTruthy();

    const third = feed.getActivityFeed({ limit: 5, cursor: second.nextCursor });
    expect(third.rows).toHaveLength(2);
    expect(third.nextCursor).toBeNull();
    expect(third.rows[1].createdAt).toBe(new Date(base).toISOString());
  });

  it("lists masked user options for the filter", () => {
    createUser("u1", "jane@example.com", "member", new Date("2026-12-01T00:00:00Z"));
    createUser("u2", "new@example.com", "member", new Date("2026-12-02T00:00:00Z"));
    const options = feed.listActivityUserOptions();
    expect(options).toEqual([
      { id: "u2", maskedEmail: "n***@example.com" },
      { id: "u1", maskedEmail: "j***@example.com" },
    ]);
  });
});
