import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-users-queries-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type QueriesModule = typeof import("./queries");
type DbSizeModule = typeof import("./db-size");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let queries: QueriesModule;
let dbSize: DbSizeModule;
let schema: SchemaModule;
let client: ClientModule;

const DAY = 24 * 60 * 60 * 1000;

function dbPath(id: string): string {
  return path.join(tmpDir, "planner-users", `${id}.db`);
}

function createUser(
  id: string,
  email: string,
  options: {
    name?: string | null;
    image?: string | null;
    role?: "owner" | "member";
    status?: "active" | "disabled";
    createdAt?: Date;
    lastLoginAt?: Date | null;
    emailVerifiedAt?: Date | null;
    deletionScheduledAt?: Date | null;
    dbSize?: number;
    password?: boolean;
  } = {},
) {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      name: options.name ?? null,
      image: options.image ?? null,
      dbPath: dbPath(id),
      role: options.role ?? "member",
      status: options.status ?? "active",
      createdAt: options.createdAt ?? new Date(),
      lastLoginAt: options.lastLoginAt ?? null,
      emailVerifiedAt: options.emailVerifiedAt === undefined ? new Date() : options.emailVerifiedAt,
      deletionScheduledAt: options.deletionScheduledAt ?? null,
      sessionVersion: 3,
    })
    .run();
  if (options.password) {
    client.systemDb
      .insert(schema.userCredentials)
      .values({ userId: id, passwordHash: "not-a-real-hash" })
      .run();
  }
  if (options.dbSize !== undefined) {
    fs.mkdirSync(path.dirname(dbPath(id)), { recursive: true });
    fs.writeFileSync(dbPath(id), Buffer.alloc(options.dbSize));
  }
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  queries = await import("./queries");
  dbSize = await import("./db-size");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  dbSize.resetDbSizeCache();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.apiTokens).run();
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.agentRuns).run();
  client.systemDb.delete(schema.userPresence).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.users).run();
  fs.rmSync(path.join(tmpDir, "planner-users"), { recursive: true, force: true });
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("listAdminUsers", () => {
  it("masks emails, reports methods, presence, DB size and paginates 25 per page", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    for (let i = 0; i < 27; i += 1) {
      createUser(`u${String(i).padStart(2, "0")}`, `user${i}@example.com`, {
        name: `User ${i}`,
        createdAt: new Date(now.getTime() - i * 60_000),
        password: i % 2 === 0,
        image: i % 3 === 0 ? "https://example.com/avatar.png" : null,
        deletionScheduledAt: i === 0 ? new Date("2026-12-21T10:00:00Z") : null,
        dbSize: i === 0 ? 2048 : undefined,
      });
    }
    client.systemDb
      .insert(schema.userPresence)
      .values({
        userId: "u00",
        area: "Money",
        device: "mobile",
        lastSeenAt: new Date(now.getTime() - 60_000),
        updatedAt: now,
      })
      .run();

    const first = queries.listAdminUsers({ now });
    expect(first.total).toBe(27);
    expect(first.rows).toHaveLength(25);
    expect(first.nextCursor).toBeTruthy();
    expect(first.rows[0]).toMatchObject({
      id: "u00",
      maskedEmail: "u***@example.com",
      name: "User 0",
      methods: "both",
      online: true,
      area: "Money",
      device: "mobile",
      deletionScheduledAt: new Date("2026-12-21T10:00:00Z"),
      dbSize: 2048,
    });
    expect(JSON.stringify(first.rows)).not.toContain("user0@example.com");

    const second = queries.listAdminUsers({ now, cursor: first.nextCursor });
    expect(second.rows).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    expect(second.rows.map((row) => row.id)).toEqual(["u25", "u26"]);
  });

  it("filters by query, status, role, method, verified and last seen window", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    createUser("owner", "owner@example.com", {
      name: "Owner Person",
      role: "owner",
      password: true,
      image: "https://example.com/o.png",
      createdAt: new Date(now.getTime() - 40 * DAY),
      lastLoginAt: new Date(now.getTime() - 2 * 60 * 60_000),
    });
    createUser("google", "google@example.com", {
      name: "Google Member",
      password: false,
      image: null,
      createdAt: new Date(now.getTime() - 2 * DAY),
      lastLoginAt: null,
      emailVerifiedAt: new Date(now.getTime() - 2 * DAY),
    });
    createUser("pw", "pw@example.com", {
      name: "Password Member",
      password: true,
      image: null,
      status: "disabled",
      createdAt: new Date(now.getTime() - 10 * DAY),
      lastLoginAt: new Date(now.getTime() - 20 * DAY),
      emailVerifiedAt: null,
    });

    const byName = queries.listAdminUsers({ q: "owner person", now });
    expect(byName.rows.map((row) => row.id)).toEqual(["owner"]);
    const byEmail = queries.listAdminUsers({ q: "GOOGLE@", now });
    expect(byEmail.rows.map((row) => row.id)).toEqual(["google"]);

    expect(queries.listAdminUsers({ status: "disabled", now }).rows.map((row) => row.id)).toEqual(["pw"]);
    expect(queries.listAdminUsers({ role: "owner", now }).rows.map((row) => row.id)).toEqual(["owner"]);
    expect(queries.listAdminUsers({ method: "google", now }).rows.map((row) => row.id)).toEqual(["google"]);
    expect(queries.listAdminUsers({ method: "password", now }).rows.map((row) => row.id)).toEqual(["pw"]);
    expect(queries.listAdminUsers({ method: "both", now }).rows.map((row) => row.id)).toEqual(["owner"]);
    expect(queries.listAdminUsers({ verified: "no", now }).rows.map((row) => row.id)).toEqual(["pw"]);
    expect(queries.listAdminUsers({ verified: "yes", now }).total).toBe(2);
    expect(queries.listAdminUsers({ lastSeen: "24h", now }).rows.map((row) => row.id)).toEqual(["owner"]);
    expect(queries.listAdminUsers({ lastSeen: "7d", now }).rows.map((row) => row.id)).toEqual(["owner"]);
    expect(queries.listAdminUsers({ lastSeen: "30d", now }).rows.map((row) => row.id)).toEqual([
      "pw",
      "owner",
    ]);
    expect(queries.listAdminUsers({ lastSeen: "never", now }).rows.map((row) => row.id)).toEqual([
      "google",
    ]);
  });

  it("sorts by created, last seen and database size with stable cursors", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    createUser("small", "small@example.com", {
      createdAt: new Date(now.getTime() - 3 * DAY),
      lastLoginAt: new Date(now.getTime() - 3 * DAY),
      dbSize: 500,
    });
    createUser("big", "big@example.com", {
      createdAt: new Date(now.getTime() - 1 * DAY),
      lastLoginAt: new Date(now.getTime() - 1 * DAY),
      dbSize: 5000,
    });
    createUser("mid", "mid@example.com", {
      createdAt: new Date(now.getTime() - 2 * DAY),
      lastLoginAt: null,
      dbSize: 1000,
    });

    expect(queries.listAdminUsers({ sort: "created", now }).rows.map((row) => row.id)).toEqual([
      "big",
      "mid",
      "small",
    ]);
    expect(queries.listAdminUsers({ sort: "lastSeen", now }).rows.map((row) => row.id)).toEqual([
      "big",
      "small",
      "mid",
    ]);
    const one = queries.listAdminUsers({ sort: "dbSize", limit: 1, now });
    expect(one.rows.map((row) => row.id)).toEqual(["big"]);
    const rest = queries.listAdminUsers({ sort: "dbSize", limit: 1, cursor: one.nextCursor, now });
    expect(rest.rows.map((row) => row.id)).toEqual(["mid"]);
    expect(queries.listAdminUsers({ cursor: "not-a-valid-cursor", now }).rows).toHaveLength(3);
  });
});

describe("getUserDetail", () => {
  it("returns metadata from system tables and never creates the user database", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    createUser("u1", "jane@example.com", {
      name: "Jane",
      password: true,
      image: "https://example.com/j.png",
      emailVerifiedAt: new Date("2026-12-01T10:00:00Z"),
      deletionScheduledAt: new Date("2026-12-21T10:00:00Z"),
    });
    client.systemDb
      .insert(schema.userPresence)
      .values({
        userId: "u1",
        area: "Tasks",
        device: "desktop",
        lastSeenAt: new Date(now.getTime() - 30_000),
        updatedAt: now,
      })
      .run();
    client.systemDb
      .insert(schema.loginEvents)
      .values([
        {
          userId: "u1",
          emailMasked: "j***@example.com",
          method: "password",
          success: true,
          reason: "ok",
          ipTrunc: "203.0.113.0/24",
          uaFamily: "Chrome desktop",
          createdAt: new Date(now.getTime() - 60_000),
        },
        {
          userId: null,
          emailMasked: "j***@example.com",
          method: "password",
          success: false,
          reason: "wrong_password",
          ipTrunc: "203.0.113.0/24",
          uaFamily: "Chrome desktop",
          createdAt: new Date(now.getTime() - 120_000),
        },
      ])
      .run();
    client.systemDb
      .insert(schema.apiTokens)
      .values({
        id: "t1",
        userId: "u1",
        name: "Laptop",
        tokenHash: "hash-should-never-leak",
        prefix: "pvl_abcd",
        scopesJson: ["tasks:read", "tasks:write"],
        autoApply: true,
        createdAt: new Date(now.getTime() - DAY),
        lastUsedAt: new Date(now.getTime() - 60_000),
      })
      .run();
    client.systemDb
      .insert(schema.emailOutbox)
      .values({
        userId: "u1",
        toEmail: "jane@example.com",
        template: "verify_email",
        variablesJson: JSON.stringify({ verifyUrl: "https://x/secret-token" }),
        status: "sent",
        attempts: 1,
        createdAt: new Date(now.getTime() - 2 * DAY),
        sentAt: new Date(now.getTime() - 2 * DAY),
      })
      .run();
    client.systemDb
      .insert(schema.adminAudit)
      .values({
        actorId: "owner",
        action: "user.disable",
        targetType: "user",
        targetId: "u1",
        detailJson: '{"maskedEmail":"j***@example.com"}',
        createdAt: new Date(now.getTime() - DAY),
      })
      .run();
    client.systemDb
      .insert(schema.agentRuns)
      .values([
        {
          userId: "u1",
          provider: "anthropic",
          model: "test",
          tokensIn: 10,
          tokensOut: 20,
          autoApplied: true,
          createdAt: new Date(now.getTime() - DAY),
        },
        {
          userId: "u1",
          provider: "openai",
          tokensIn: 5,
          tokensOut: 7,
          autoApplied: false,
          createdAt: new Date(now.getTime() - 10 * DAY),
        },
      ])
      .run();
    client.systemDb
      .insert(schema.systemSettings)
      .values([
        { key: "user:u1:agent_auto_apply_off", value: "true" },
        { key: "user:u1:agent_daily_cap", value: "42" },
      ])
      .run();

    const detail = queries.getUserDetail("u1", now);
    expect(detail).not.toBeNull();
    if (!detail) return;
    expect(detail).toMatchObject({
      id: "u1",
      email: "jane@example.com",
      name: "Jane",
      role: "member",
      status: "active",
      sessionVersion: 3,
      deletionScheduledAt: new Date("2026-12-21T10:00:00Z"),
      hasPassword: true,
      methods: "both",
      dbSize: null,
      agentCounters: {
        totalRuns: 2,
        runsLast7Days: 1,
        autoApplied: 1,
        tokensIn: 15,
        tokensOut: 27,
      },
      agentControls: { autoApplyOff: true, dailyCap: 42 },
      presence: { area: "Tasks", device: "desktop", online: true },
    });
    expect(detail?.loginEvents).toHaveLength(2);
    expect(detail?.loginEvents[0].emailMasked).toBe("j***@example.com");
    expect(detail?.tokens).toHaveLength(1);
    expect(detail?.tokens[0]).toMatchObject({ prefix: "pvl_abcd", active: true, scopes: ["tasks:read", "tasks:write"] });
    expect(JSON.stringify(detail?.tokens)).not.toContain("hash-should-never-leak");
    expect(detail?.emailHistory).toHaveLength(1);
    expect(detail?.emailHistory[0]).toMatchObject({ template: "verify_email", status: "sent" });
    expect(JSON.stringify(detail?.emailHistory)).not.toContain("secret-token");
    expect(detail?.auditEntries).toHaveLength(1);
    expect(detail?.auditEntries[0].action).toBe("user.disable");
    expect(fs.existsSync(dbPath("u1"))).toBe(false);
  });

  it("is graceful when optional tables are empty and returns null for unknown ids", () => {
    createUser("u2", "plain@example.com", { emailVerifiedAt: null });
    const detail = queries.getUserDetail("u2");
    expect(detail).toMatchObject({
      methods: "google",
      dbSize: null,
      agentCounters: {
        totalRuns: 0,
        runsLast7Days: 0,
        autoApplied: 0,
        tokensIn: 0,
        tokensOut: 0,
        lastRunAt: null,
      },
      agentControls: { autoApplyOff: false, dailyCap: null },
      presence: null,
    });
    expect(detail?.loginEvents).toEqual([]);
    expect(detail?.emailHistory).toEqual([]);
    expect(detail?.auditEntries).toEqual([]);
    expect(detail?.tokens).toEqual([]);
    expect(queries.getUserDetail("missing")).toBeNull();
    expect(queries.getUserDetail("")).toBeNull();
  });
});
