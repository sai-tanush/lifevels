import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-system-security-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type SecurityModule = typeof import("./security");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let security: SecurityModule;
let schema: SchemaModule;
let client: ClientModule;

const NOW = new Date("2026-12-23T12:00:00Z");
const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

function minutesAgo(minutes: number): Date {
  return new Date(NOW.getTime() - minutes * MIN_MS);
}

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * DAY_MS);
}

function addLoginEvent(input: {
  success?: boolean;
  reason?: (typeof schema.loginEvents.$inferInsert)["reason"];
  ipTrunc?: string | null;
  at: Date;
}) {
  client.systemDb
    .insert(schema.loginEvents)
    .values({
      emailMasked: "j***@example.com",
      method: "password",
      success: input.success ?? false,
      reason: input.reason ?? "wrong_password",
      ipTrunc: input.ipTrunc === undefined ? "203.0.113.0/24" : input.ipTrunc,
      uaFamily: "Chrome desktop",
      createdAt: input.at,
    })
    .run();
}

function seedBaseline(): void {
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.apiTokens).run();
  client.systemDb.delete(schema.users).run();

  client.systemDb
    .insert(schema.users)
    .values([
      {
        id: "u1",
        email: "owner@example.com",
        dbPath: path.join(process.env.USERS_DIR!, "u1.db"),
        role: "owner",
        status: "active",
        createdAt: minutesAgo(60),
      },
      {
        id: "u2",
        email: "member@example.com",
        dbPath: path.join(process.env.USERS_DIR!, "u2.db"),
        role: "member",
        status: "active",
        createdAt: daysAgo(2),
      },
      {
        id: "u3",
        email: "old@example.com",
        dbPath: path.join(process.env.USERS_DIR!, "u3.db"),
        role: "member",
        status: "disabled",
        createdAt: daysAgo(3),
      },
      {
        id: "u4",
        email: "yesterday@example.com",
        dbPath: path.join(process.env.USERS_DIR!, "u4.db"),
        role: "member",
        status: "active",
        createdAt: daysAgo(1),
      },
    ])
    .run();

  addLoginEvent({ ipTrunc: "203.0.113.0/24", at: minutesAgo(30), reason: "wrong_password" });
  addLoginEvent({ ipTrunc: "203.0.113.0/24", at: daysAgo(2), reason: "wrong_password" });
  addLoginEvent({ ipTrunc: null, at: minutesAgo(20), reason: "rate_limited" });
  addLoginEvent({ ipTrunc: "198.51.100.0/24", at: minutesAgo(120), reason: "disabled" });
  addLoginEvent({ success: true, reason: "ok", ipTrunc: "203.0.113.0/24", at: minutesAgo(10) });
  addLoginEvent({ ipTrunc: "203.0.113.0/24", at: daysAgo(8), reason: "wrong_password" });

  client.systemDb
    .insert(schema.authAttempts)
    .values([
      {
        key: "login:email:jane@example.com",
        count: 10,
        windowStart: minutesAgo(10),
      },
      {
        key: "login:ip:203.0.113.42",
        count: 30,
        windowStart: minutesAgo(120),
      },
      {
        key: "signup:ip:198.51.100.7",
        count: 2,
        windowStart: minutesAgo(5),
      },
      {
        key: "agent:token:tok_secret_id",
        count: 60,
        windowStart: minutesAgo(20),
      },
    ])
    .run();

  client.systemDb
    .insert(schema.apiTokens)
    .values([
      {
        id: "tok1",
        userId: "u1",
        name: "Test token",
        tokenHash: "hash-token-1",
        prefix: "pvl_abc1",
        scopesJson: ["tasks:read"],
        autoApply: false,
        createdAt: minutesAgo(60),
      },
      {
        id: "tok2",
        userId: "u2",
        name: "Revoked token",
        tokenHash: "hash-token-2",
        prefix: "pvl_abc2",
        scopesJson: ["tasks:read"],
        autoApply: false,
        createdAt: daysAgo(2),
        revokedAt: daysAgo(1),
      },
      {
        id: "tok3",
        userId: "u3",
        name: "Old token",
        tokenHash: "hash-token-3",
        prefix: "pvl_abc3",
        scopesJson: ["tasks:read"],
        autoApply: false,
        createdAt: daysAgo(10),
      },
    ])
    .run();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  security = await import("./security");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  seedBaseline();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("getSecurityOverview", () => {
  it("aggregates failed sign-ins by reason and masked IP prefix over 24 h and 7 d", () => {
    const overview = security.getSecurityOverview(NOW);
    expect(overview.failed.last24h).toBe(3);
    expect(overview.failed.last7d).toBe(4);
    expect(overview.failed.lastHour).toBe(2);
    expect(overview.failed.byReason).toEqual([
      { reason: "wrong_password", last24h: 1, last7d: 2 },
      { reason: "disabled", last24h: 1, last7d: 1 },
      { reason: "rate_limited", last24h: 1, last7d: 1 },
    ]);
    expect(overview.failed.ipPrefixes).toEqual([
      { prefix: "203.0.113.0/24", last24h: 1, last7d: 2 },
      { prefix: "198.51.100.0/24", last24h: 1, last7d: 1 },
      { prefix: "unknown", last24h: 1, last7d: 1 },
    ]);
  });

  it("reports rate-limit hits, masked subjects, API token creations and daily signups", () => {
    const overview = security.getSecurityOverview(NOW);
    expect(overview.rateLimits).toMatchObject({
      last24h: 3,
      last7d: 3,
      atLimitLastHour: 2,
    });
    expect(overview.rateLimits.top).toHaveLength(3);
    expect(overview.rateLimits.top.map((row) => row.subject).sort()).toEqual(
      ["203.0.113.0/24", "j***@example.com", "tok_se…"].sort(),
    );
    expect(overview.rateLimits.top.every((row) => row.limit !== null)).toBe(true);

    expect(overview.apiTokens.last24h).toBe(1);
    expect(overview.apiTokens.last7d).toBe(2);
    expect(overview.apiTokens.recent.map((row) => row.id)).toEqual(["tok1", "tok2"]);
    expect(overview.apiTokens.recent[0]).toMatchObject({
      maskedEmail: "o***@example.com",
      prefix: "pvl_abc1",
      status: "active",
    });
    expect(overview.apiTokens.recent[1]).toMatchObject({
      maskedEmail: "m***@example.com",
      status: "revoked",
    });

    expect(overview.newUsers.days).toHaveLength(7);
    expect(overview.newUsers.days.map((day) => day.date)).toEqual([
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
    ]);
    expect(overview.newUsers.days.map((day) => day.count)).toEqual([0, 0, 0, 1, 1, 1, 1]);
    expect(overview.newUsers.today).toBe(1);
    expect(overview.newUsers.total7d).toBe(4);
    expect(overview.spikes).toEqual([]);

    const serialized = JSON.stringify(overview);
    expect(serialized).not.toContain("jane@example.com");
    expect(serialized).not.toContain("203.0.113.42");
    expect(serialized).not.toContain("owner@example.com");
    expect(serialized).not.toContain("hash-token");
    expect(serialized).not.toContain("tok_secret_id");
    expect(serialized).not.toContain("Test token");
  });

  it("surfaces owner-password and admin re-auth lockouts at their limits", () => {
    client.systemDb
      .insert(schema.authAttempts)
      .values([
        { key: "login:owner:global", count: 20, windowStart: minutesAgo(5) },
        { key: "admin:reauth:owner-123456", count: 5, windowStart: minutesAgo(2) },
      ])
      .run();
    const overview = security.getSecurityOverview(NOW);
    expect(overview.rateLimits.top).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: "login:owner",
          label: "Owner password · global",
          count: 20,
          limit: 20,
        }),
        expect.objectContaining({
          category: "admin:reauth",
          label: "Admin re-auth · user",
          subject: "owner-…",
          count: 5,
          limit: 5,
        }),
      ]),
    );
  });

  it("flags a burst of failed sign-ins in the last hour", () => {
    for (let index = 0; index < 25; index += 1) {
      addLoginEvent({ ipTrunc: "203.0.113.0/24", at: minutesAgo(5) });
    }
    const overview = security.getSecurityOverview(NOW);
    expect(overview.failed.lastHour).toBe(27);
    expect(overview.spikes.map((spike) => spike.kind)).toContain("failed_signins");
    expect(overview.spikes[0].detail).toContain("27 failed sign-in(s) in the last hour");
  });

  it("flags at-limit rate-limit bursts and token spikes", () => {
    const inserts = Array.from({ length: 5 }, (_, index) => ({
      key: `login:email:burst${index}@example.com`,
      count: 10,
      windowStart: minutesAgo(3),
    }));
    client.systemDb.insert(schema.authAttempts).values(inserts).run();
    for (let index = 0; index < 10; index += 1) {
      client.systemDb
        .insert(schema.apiTokens)
        .values({
          id: `burst-token-${index}`,
          userId: "u1",
          name: "Burst token",
          tokenHash: `burst-hash-${index}`,
          prefix: `pvl_b${index}`,
          scopesJson: ["tasks:read"],
          autoApply: false,
          createdAt: minutesAgo(10),
        })
        .run();
    }
    const overview = security.getSecurityOverview(NOW);
    const kinds = overview.spikes.map((spike) => spike.kind);
    expect(kinds).toContain("rate_limits");
    expect(kinds).toContain("api_tokens");
  });
});

describe("detectSecuritySpikes", () => {
  const base = {
    failedLastHour: 0,
    failed7d: 0,
    rateLimitKeysLastHour: 0,
    rateLimitHits24h: 0,
    tokens24h: 0,
    newUsersToday: 0,
    newUsersAvgPrior6: 0,
  };

  it("returns no flags for quiet metrics", () => {
    expect(security.detectSecuritySpikes(base)).toEqual([]);
    expect(
      security.detectSecuritySpikes({
        ...base,
        failedLastHour: 4,
        failed7d: 1000,
        rateLimitKeysLastHour: 4,
        rateLimitHits24h: 24,
        tokens24h: 9,
        newUsersToday: 9,
        newUsersAvgPrior6: 0,
      }),
    ).toEqual([]);
  });

  it("flags failed sign-in spikes by absolute count or multiple of the hourly average", () => {
    expect(security.detectSecuritySpikes({ ...base, failedLastHour: 25 }).map((s) => s.kind)).toEqual([
      "failed_signins",
    ]);
    expect(
      security.detectSecuritySpikes({ ...base, failedLastHour: 6, failed7d: 100 }).map(
        (spike) => spike.kind,
      ),
    ).toEqual(["failed_signins"]);
    expect(
      security.detectSecuritySpikes({ ...base, failedLastHour: 5, failed7d: 1200 }),
    ).toEqual([]);
  });

  it("flags rate-limit hits, API token spikes and new-account spikes", () => {
    expect(
      security.detectSecuritySpikes({ ...base, rateLimitKeysLastHour: 5 }).map((s) => s.kind),
    ).toEqual(["rate_limits"]);
    expect(
      security.detectSecuritySpikes({ ...base, rateLimitHits24h: 25 }).map((s) => s.kind),
    ).toEqual(["rate_limits"]);
    expect(security.detectSecuritySpikes({ ...base, tokens24h: 10 }).map((s) => s.kind)).toEqual([
      "api_tokens",
    ]);
    expect(
      security.detectSecuritySpikes({ ...base, newUsersToday: 10, newUsersAvgPrior6: 2 }).map(
        (s) => s.kind,
      ),
    ).toEqual(["new_users"]);
    expect(
      security.detectSecuritySpikes({ ...base, newUsersToday: 10, newUsersAvgPrior6: 4 }),
    ).toEqual([]);
  });
});
