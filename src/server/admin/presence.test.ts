import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-presence-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type PresenceModule = typeof import("./presence");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let presence: PresenceModule;
let schema: SchemaModule;
let client: ClientModule;

function createUser(id: string, email: string, status: "active" | "disabled" = "active") {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
      role: "member",
      status,
    })
    .run();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  presence = await import("./presence");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  presence.resetPresenceState();
  client.systemDb.delete(schema.userPresence).run();
  client.systemDb.delete(schema.users).run();
});

afterEach(() => {
  presence.resetPresenceState();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("areaForPath", () => {
  it("maps known app paths to fixed area labels", () => {
    expect(presence.areaForPath("/finance")).toBe("Money");
    expect(presence.areaForPath("/finance/accounts/123")).toBe("Money");
    expect(presence.areaForPath("/tasks")).toBe("Tasks");
    expect(presence.areaForPath("/tasks?view=today")).toBe("Tasks");
    expect(presence.areaForPath("/hobbies/abc-123")).toBe("Habits");
    expect(presence.areaForPath("/calendar")).toBe("Time Map");
    expect(presence.areaForPath("/gym/log")).toBe("Gym");
    expect(presence.areaForPath("/agent")).toBe("Agent");
    expect(presence.areaForPath("/api/v1/tasks")).toBe("Agent");
    expect(presence.areaForPath("/settings/account")).toBe("Settings");
    expect(presence.areaForPath("/daily/2026-12-23")).toBe("Today");
    expect(presence.areaForPath("/goals/abc")).toBe("Goals");
    expect(presence.areaForPath("/admin/audit")).toBe("Admin");
  });

  it("never includes ids, query strings or unknown paths", () => {
    expect(presence.areaForPath("/goals/secret-goal-id?token=abc#frag")).toBe("Goals");
    expect(presence.areaForPath("/totally-unknown/abc?x=1")).toBe("Other");
    expect(presence.areaForPath("")).toBe("Other");
    expect(presence.areaForPath("finance")).toBe("Other");
  });
});

describe("device and presence filters", () => {
  it("classifies mobile and desktop user agents", () => {
    expect(
      presence.deviceForUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("mobile");
    expect(presence.deviceForUserAgent("Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36")).toBe(
      "desktop",
    );
    expect(presence.deviceForUserAgent(null)).toBe("desktop");
  });

  it("skips auth, health, e2e, static assets and non-agent APIs", () => {
    expect(presence.shouldRecordPresence("/dashboard")).toBe(true);
    expect(presence.shouldRecordPresence("/tasks?view=today")).toBe(true);
    expect(presence.shouldRecordPresence("/admin")).toBe(true);
    expect(presence.shouldRecordPresence("/api/v1/tasks")).toBe(true);
    expect(presence.shouldRecordPresence("/api/health")).toBe(false);
    expect(presence.shouldRecordPresence("/health")).toBe(false);
    expect(presence.shouldRecordPresence("/api/e2e/reset")).toBe(false);
    expect(presence.shouldRecordPresence("/api/auth/test-login")).toBe(false);
    expect(presence.shouldRecordPresence("/api/export/json")).toBe(false);
    expect(presence.shouldRecordPresence("/favicon.ico")).toBe(false);
    expect(presence.shouldRecordPresence("/icons/icon-192.png")).toBe(false);
    expect(presence.shouldRecordPresence("/api/backups")).toBe(false);
    expect(presence.shouldRecordPresence("/not-a-real-page")).toBe(false);
  });
});

describe("shouldTrackPresence", () => {
  it("ignores admin paths for non-owners and inactive owners", () => {
    const activeOwner = { role: "owner" as const, status: "active" as const };
    const activeMember = { role: "member" as const, status: "active" as const };
    const disabledOwner = { role: "owner" as const, status: "disabled" as const };

    expect(presence.shouldTrackPresence("/admin", activeOwner)).toBe(true);
    expect(presence.shouldTrackPresence("/admin/audit", activeOwner)).toBe(true);
    expect(presence.shouldTrackPresence("/admin", activeMember)).toBe(false);
    expect(presence.shouldTrackPresence("/admin/audit", activeMember)).toBe(false);
    expect(presence.shouldTrackPresence("/api/admin/users", activeMember)).toBe(false);
    expect(presence.shouldTrackPresence("/admin?from=sidebar", activeMember)).toBe(false);
    expect(presence.shouldTrackPresence("/admin", disabledOwner)).toBe(false);
    expect(presence.shouldTrackPresence("/admin", null)).toBe(false);
  });

  it("keeps normal app pages for active members and drops 404 paths", () => {
    const activeOwner = { role: "owner" as const, status: "active" as const };
    const activeMember = { role: "member" as const, status: "active" as const };
    expect(presence.shouldTrackPresence("/dashboard", activeMember)).toBe(true);
    expect(presence.shouldTrackPresence("/tasks?view=today", activeMember)).toBe(true);
    expect(presence.shouldTrackPresence("/api/v1/tasks", activeMember)).toBe(true);
    expect(presence.shouldTrackPresence("/totally-unknown/page", activeMember)).toBe(false);
    expect(presence.shouldTrackPresence("/totally-unknown/page", activeOwner)).toBe(false);
  });
});

describe("recordPresence and getOnlineUsers", () => {
  it("throttles to one write per user per 60 s and batches flushes", () => {
    createUser("u1", "jane@example.com");
    const now = Date.now();
    expect(presence.recordPresence("u1", { area: "Money", device: "desktop" }, now)).toBe(true);
    expect(presence.recordPresence("u1", { area: "Tasks", device: "mobile" }, now + 59_000)).toBe(
      false,
    );
    expect(client.systemDb.select().from(schema.userPresence).all()).toHaveLength(0);

    expect(presence.flushPresence(now + 61_000)).toBe(1);
    const rows = client.systemDb.select().from(schema.userPresence).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe("u1");
    expect(rows[0].area).toBe("Money");
    expect(rows[0].device).toBe("desktop");
    expect(rows[0].lastSeenAt.getTime()).toBe(now);

    expect(presence.recordPresence("u1", { area: "Tasks", device: "mobile" }, now + 61_000)).toBe(
      true,
    );
    presence.flushPresence(now + 62_000);
    const updated = client.systemDb.select().from(schema.userPresence).all();
    expect(updated[0].area).toBe("Tasks");
    expect(updated[0].device).toBe("mobile");
  });

  it("flushes several users in one batch and swallows invalid input", () => {
    createUser("u1", "one@example.com");
    createUser("u2", "two@example.com");
    const now = Date.now();
    expect(presence.recordPresence("u1", { area: "Tasks", device: "desktop" }, now)).toBe(true);
    expect(presence.recordPresence("u2", { area: "Gym", device: "mobile" }, now)).toBe(true);
    expect(presence.recordPresence("", { area: "Tasks", device: "desktop" }, now)).toBe(false);
    expect(presence.recordPresence("u1", { area: "  ", device: "desktop" }, now + 100_000)).toBe(
      false,
    );
    expect(presence.flushPresence(now + 500)).toBe(2);
    expect(client.systemDb.select().from(schema.userPresence).all()).toHaveLength(2);
  });

  it("lists active online users within the window with masked emails", () => {
    createUser("u1", "jane@example.com");
    createUser("u2", "disabled@example.com", "disabled");
    createUser("u3", "old@example.com");
    createUser("u4", "recent@example.com");
    const now = Date.now();
    presence.recordPresence("u1", { area: "Money", device: "desktop" }, now - 60_000);
    presence.recordPresence("u2", { area: "Tasks", device: "desktop" }, now - 60_000);
    presence.recordPresence("u3", { area: "Tasks", device: "desktop" }, now - 10 * 60_000);
    presence.recordPresence("u4", { area: "Agent", device: "mobile" }, now - 30_000);

    const online = presence.getOnlineUsers(5 * 60_000);
    expect(online.map((row) => row.userId)).toEqual(["u4", "u1"]);
    expect(online[0].maskedEmail).toBe("r***@example.com");
    expect(online[0].area).toBe("Agent");
    expect(online[0].device).toBe("mobile");
    expect(online[1].area).toBe("Money");
    expect(online[1].device).toBe("desktop");
    expect(online[1].maskedEmail).toBe("j***@example.com");
  });

  it("purges presence older than 30 days", () => {
    createUser("u1", "one@example.com");
    createUser("u2", "two@example.com");
    const now = Date.now();
    presence.recordPresence("u1", { area: "Tasks", device: "desktop" }, now - 31 * 24 * 60 * 60 * 1000);
    presence.recordPresence("u2", { area: "Tasks", device: "desktop" }, now - 29 * 24 * 60 * 60 * 1000);
    presence.flushPresence(now);
    const deleted = presence.purgePresenceBefore(new Date(now - 30 * 24 * 60 * 60 * 1000));
    expect(deleted).toBe(1);
    expect(client.systemDb.select().from(schema.userPresence).all().map((row) => row.userId)).toEqual([
      "u2",
    ]);
  });
});
