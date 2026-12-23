import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-retention-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type LoginEventsModule = typeof import("@/server/admin/login-events");
type PresenceModule = typeof import("@/server/admin/presence");
type AuditModule = typeof import("@/server/admin/audit");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let events: LoginEventsModule;
let presence: PresenceModule;
let audit: AuditModule;
let schema: SchemaModule;
let client: ClientModule;

const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  events = await import("@/server/admin/login-events");
  presence = await import("@/server/admin/presence");
  audit = await import("@/server/admin/audit");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  presence.resetPresenceState();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.userPresence).run();
  client.systemDb.delete(schema.adminAudit).run();
});

afterAll(() => {
  presence.resetPresenceState();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin-retention daily job", () => {
  it("is registered as a global daily job and purges old login events and presence", async () => {
    const { getJob } = await import("./registry");
    const job = getJob("admin-retention");
    expect(job).toBeTruthy();
    expect(job?.perUser).toBe(false);

    const now = Date.now();
    events.recordLoginEvent({
      email: "old@example.com",
      method: "password",
      success: true,
      reason: "ok",
      now: new Date(now - 181 * DAY_MS),
    });
    events.recordLoginEvent({
      email: "new@example.com",
      method: "password",
      success: true,
      reason: "ok",
      now: new Date(now - 179 * DAY_MS),
    });

    presence.recordPresence("u-old", { area: "Tasks", device: "desktop" }, now - 31 * DAY_MS);
    presence.recordPresence("u-new", { area: "Gym", device: "mobile" }, now - 29 * DAY_MS);
    presence.flushPresence(now);

    audit.recordAdminAudit({
      actorId: "owner-1",
      action: "keep.forever",
      targetType: "system",
      now: new Date(now - 400 * DAY_MS),
    });

    const message = await job!.fn();
    expect(String(message)).toContain("purged 1 login event(s), 1 presence row(s)");

    const remainingLogins = client.systemDb
      .select()
      .from(schema.loginEvents)
      .all()
      .map((row) => row.emailMasked);
    expect(remainingLogins).toEqual(["n***@example.com"]);
    expect(
      client.systemDb
        .select()
        .from(schema.userPresence)
        .all()
        .map((row) => row.userId),
    ).toEqual(["u-new"]);
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(1);
  });
});
