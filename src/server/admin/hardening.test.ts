import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-hardening-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");
type UsersQueries = typeof import("./users/queries");
type ErrorsQueries = typeof import("./errors/queries");
type AgentLogs = typeof import("./agent/logs");
type AuditModule = typeof import("./audit");
type FeedModule = typeof import("./activity/feed");

let client: ClientModule;
let schema: SchemaModule;
let usersQueries: UsersQueries;
let errorsQueries: ErrorsQueries;
let agentLogs: AgentLogs;
let audit: AuditModule;
let feed: FeedModule;

const HOSTILE_STRINGS = [
  "%",
  "_",
  "' OR 1=1 --",
  '"; drop table users; --',
  "'; update users set role = 'owner' --",
  `<script>alert("x")</script>`,
  "x".repeat(10_000),
];

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
  usersQueries = await import("./users/queries");
  errorsQueries = await import("./errors/queries");
  agentLogs = await import("./agent/logs");
  audit = await import("./audit");
  feed = await import("./activity/feed");
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function seed() {
  const now = new Date();
  client.systemDb.delete(schema.users).run();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.activityEvents).run();
  client.systemDb.delete(schema.activityDaily).run();
  client.systemDb.delete(schema.appErrors).run();
  client.systemDb.delete(schema.appErrorHits).run();
  client.systemDb.delete(schema.agentRuns).run();

  for (let index = 0; index < 120; index += 1) {
    const id = `user-${index % 3}`;
    if (index < 3) {
      client.systemDb
        .insert(schema.users)
        .values({
          id,
          email: `member-${index}@example.com`,
          name: `Member ${index}`,
          image: null,
          dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
          role: index === 0 ? "owner" : "member",
          status: "active",
          emailVerifiedAt: now,
          lastLoginAt: now,
          sessionVersion: 0,
          createdAt: now,
        })
        .run();
      client.systemDb
        .insert(schema.loginEvents)
        .values({
          id: `login-${index}`,
          userId: id,
          emailMasked: `m***@example.com`,
          method: "password",
          success: true,
          reason: "ok",
          ipTrunc: "203.0.113.0/24",
          uaFamily: "Chrome desktop",
          createdAt: now,
        })
        .run();
    }
    client.systemDb
      .insert(schema.adminAudit)
      .values({
        id: `audit-${String(index).padStart(3, "0")}`,
        actorId: "user-0",
        action: "user.enable",
        targetType: "user",
        targetId: id,
        detailJson: "{}",
        ipTrunc: "203.0.113.0/24",
        createdAt: new Date(now.getTime() - index * 1000),
      })
      .run();
    client.systemDb
      .insert(schema.activityEvents)
      .values({
        id: `activity-${String(index).padStart(3, "0")}`,
        userId: "user-1",
        area: "Tasks",
        action: "task.created",
        createdAt: new Date(now.getTime() - index * 1000),
      })
      .run();
    client.systemDb
      .insert(schema.agentRuns)
      .values({
        id: `run-${String(index).padStart(3, "0")}`,
        userId: "user-1",
        provider: "openai",
        model: "gpt-test",
        status: "ok",
        latencyMs: 100,
        createdAt: new Date(now.getTime() - index * 1000),
      })
      .run();
  }

  for (let index = 0; index < 3; index += 1) {
    client.systemDb
      .insert(schema.appErrors)
      .values({
        id: `error-${index}`,
        fingerprint: `fp-${index}`,
        source: "client",
        name: "Error",
        messageRedacted: "redacted",
        count: 1,
        firstSeen: now,
        lastSeen: now,
        status: "open",
      })
      .run();
  }
}

beforeEach(() => {
  seed();
});

describe("hostile filters stay parameterised and bounded", () => {
  it("caps user list pages and accepts hostile search strings", () => {
    for (const value of HOSTILE_STRINGS) {
      const page = usersQueries.listAdminUsers({ q: value, limit: 10_000 });
      expect(page.rows.length).toBeLessThanOrEqual(25);
      expect(page.pageSize).toBeLessThanOrEqual(100);
      expect(page.total).toBeLessThanOrEqual(3);
      expect(() => usersQueries.listAdminUsers({ cursor: value, sort: "created" })).not.toThrow();
    }
    const capped = usersQueries.listAdminUsers({ limit: 10_000 });
    expect(capped.pageSize).toBe(100);
    expect(capped.rows.length).toBeLessThanOrEqual(100);
    expect(usersQueries.getUserDetail("x".repeat(10_000))).toBeNull();
  });

  it("caps activity feed pages and rejects hostile filters safely", () => {
    for (const value of HOSTILE_STRINGS) {
      const page = feed.getActivityFeed({
        userId: value,
        area: value,
        action: value,
        cursor: value,
        limit: 10_000,
      });
      expect(page.rows.length).toBeLessThanOrEqual(100);
    }
    const wide = feed.getActivityFeed({ limit: 10_000 });
    expect(wide.rows.length).toBeLessThanOrEqual(100);
    expect(wide.rows.length).toBeGreaterThan(0);
  });

  it("caps agent run pages and parameterises every filter", () => {
    for (const value of HOSTILE_STRINGS) {
      const page = agentLogs.queryAgentRuns({
        user: value,
        model: value,
        provider: value,
        status: value,
        errorCode: value,
        cursor: `${Date.now()}_${value}`,
        limit: 10_000,
      });
      expect(page.rows.length).toBeLessThanOrEqual(50);
    }
    const capped = agentLogs.queryAgentRuns({ range: "all", limit: 10_000 });
    expect(capped.rows.length).toBeLessThanOrEqual(50);
    expect(capped.rows.length).toBe(50);
  });

  it("bounds audit pages and searches hostile terms literally", () => {
    const page = audit.queryAdminAudit({ limit: 10_000 });
    expect(page.rows.length).toBe(50);
    expect(page.nextCursor).not.toBeNull();
    for (const value of HOSTILE_STRINGS) {
      const filtered = audit.queryAdminAudit({ action: value, target: value, date: value });
      expect(filtered.rows.length).toBeLessThanOrEqual(50);
    }
    // A quote or % in the search box must not become SQL wildcard/syntax.
    const quote = audit.queryAdminAudit({ action: "' OR 1=1 --" });
    expect(quote.rows.every((row) => row.action.includes("' OR 1=1 --"))).toBe(true);
    expect(quote.rows.length).toBe(0);
  });

  it("filters grouped errors by safe enums and rejects huge ids", () => {
    for (const value of HOSTILE_STRINGS) {
      expect(
        errorsQueries.listAdminErrors({ status: value, source: value, range: value }).length,
      ).toBeLessThanOrEqual(200);
      expect(errorsQueries.getAdminErrorDetail(value)).toBeNull();
    }
    expect(errorsQueries.listAdminErrors({}).length).toBeLessThanOrEqual(200);
  });

  it("keeps admin audit detail redacted and bounded on hostile writes", () => {
    const row = audit.recordAdminAudit({
      actorId: "user-0",
      action: "x".repeat(10_000),
      targetType: "y".repeat(10_000),
      targetId: "z".repeat(10_000),
      detail: {
        email: "private@example.com",
        token: "sk-secret-1234567890abcdefghijklmnop",
        note: "x".repeat(10_000),
      },
      ip: "203.0.113.9",
    });
    expect(row.action.length).toBeLessThanOrEqual(120);
    expect(row.targetType.length).toBeLessThanOrEqual(80);
    expect(row.targetId?.length).toBeLessThanOrEqual(200);
    expect(Buffer.byteLength(row.detailJson, "utf8")).toBeLessThanOrEqual(
      audit.ADMIN_AUDIT_DETAIL_MAX_BYTES,
    );
    expect(row.detailJson).not.toContain("private@example.com");
    expect(row.detailJson).not.toContain("sk-secret");
  });
});

describe("admin log leakage guard", () => {
  it("no admin source logs raw email, token, password or secret fields", () => {
    const dirs = [
      path.join(process.cwd(), "src", "server", "admin"),
      path.join(process.cwd(), "src", "app", "(admin)"),
      path.join(process.cwd(), "src", "components", "admin"),
      path.join(process.cwd(), "src", "app", "api", "admin"),
    ];
    const files: string[] = [];
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const child = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(child);
        else if (/\.(?:ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          files.push(child);
        }
      }
    };
    dirs.forEach(walk);
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      const calls = source.match(/console\.\w+\([\s\S]*?\)\s*;/g) ?? [];
      for (const call of calls) {
        if (
          /(?:\.email\b|\.emailMasked\b|\.token\b|\.tokenHash\b|tokenHash|passwordHash|apiKey|variablesJson)/i.test(
            call,
          )
        ) {
          offenders.push(`${path.relative(process.cwd(), file)}: ${call.slice(0, 120)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
