import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-overview-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type OverviewModule = typeof import("./overview");
type PresenceModule = typeof import("./presence");
type LoginEventsModule = typeof import("./login-events");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let overview: OverviewModule;
let presence: PresenceModule;
let events: LoginEventsModule;
let schema: SchemaModule;
let client: ClientModule;

const DAY_MS = 24 * 60 * 60 * 1000;

function createUser(
  id: string,
  email: string,
  options: { role?: "owner" | "member"; status?: "active" | "disabled"; createdAt: Date },
) {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
      role: options.role ?? "member",
      status: options.status ?? "active",
      createdAt: options.createdAt,
    })
    .run();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  overview = await import("./overview");
  presence = await import("./presence");
  events = await import("./login-events");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  presence.resetPresenceState();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.userPresence).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  presence.resetPresenceState();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("getAdminOverview", () => {
  it("counts users, signups, online users and failed sign-ins from metadata only", () => {
    const now = new Date();
    createUser("u1", "jane@example.com", { createdAt: new Date(now.getTime() - 2 * DAY_MS) });
    createUser("u2", "bob@example.com", {
      role: "owner",
      createdAt: new Date(now.getTime() - 10 * DAY_MS),
    });
    createUser("u3", "disabled@example.com", {
      status: "disabled",
      createdAt: new Date(now.getTime() - DAY_MS),
    });

    presence.recordPresence("u1", { area: "Money", device: "desktop" }, now.getTime() - 60_000);
    presence.recordPresence("u2", { area: "Tasks", device: "mobile" }, now.getTime() - 30_000);
    presence.recordPresence("u3", { area: "Tasks", device: "desktop" }, now.getTime() - 60_000);

    events.recordLoginEvent({
      email: "jane@example.com",
      method: "password",
      success: false,
      reason: "wrong_password",
      now: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    });
    events.recordLoginEvent({
      email: "oldfail@example.com",
      method: "password",
      success: false,
      reason: "wrong_password",
      now: new Date(now.getTime() - 25 * 60 * 60 * 1000),
    });
    events.recordLoginEvent({
      email: "success@example.com",
      method: "password",
      success: true,
      reason: "ok",
      now: new Date(now.getTime() - 60_000),
    });

    const data = overview.getAdminOverview(now);
    expect(data.totalUsers).toBe(3);
    expect(data.activeNow).toBe(2);
    expect(data.signupsLast7Days).toBe(2);
    expect(data.failedSignInsLast24h).toBe(1);
    expect(data.onlineUsers.map((row) => row.userId)).toEqual(["u2", "u1"]);
    expect(data.onlineUsers[0]).toMatchObject({
      maskedEmail: "b***@example.com",
      area: "Tasks",
      device: "mobile",
    });
    expect(data.recentFailedSignIns.map((row) => row.emailMasked)).toEqual([
      "j***@example.com",
      "o***@example.com",
    ]);
  });
});
