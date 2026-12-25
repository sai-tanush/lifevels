import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-system-ratelimits-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RateLimitsModule = typeof import("./rate-limits");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let rateLimits: RateLimitsModule;
let schema: SchemaModule;
let client: ClientModule;

const NOW = new Date("2026-12-23T10:00:00Z");

function seedKeys(): void {
  client.systemDb.delete(schema.authAttempts).run();
  const rows = [
    { key: "login:email:jane@example.com", count: 10 },
    { key: "forgot:email:Jane@Example.com", count: 3 },
    { key: "resend:email:jane@example.com", count: 2 },
    { key: "login:email:other@example.com", count: 4 },
    { key: "login:ip:203.0.113.42", count: 30 },
    { key: "forgot:ip:203.0.113.42", count: 10 },
    { key: "signup:ip:203.0.113.99", count: 5 },
    { key: "login:ip:198.51.100.7", count: 12 },
    { key: "agent:token:tok_abcdef123", count: 60 },
    { key: "agent:session:user-1", count: 60 },
    { key: "agent:proposals:abc", count: 20 },
  ];
  for (const row of rows) {
    client.systemDb
      .insert(schema.authAttempts)
      .values({ key: row.key, count: row.count, windowStart: NOW })
      .run();
  }
}

function keys(): string[] {
  return client.systemDb
    .select({ key: schema.authAttempts.key })
    .from(schema.authAttempts)
    .all()
    .map((row) => row.key)
    .sort();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  rateLimits = await import("./rate-limits");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  seedKeys();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("clearAuthAttempts", () => {
  it("clears every counter for an email across login, forgot and resend keys", () => {
    expect(rateLimits.clearAuthAttempts("email", " Jane@Example.com ")).toEqual({
      scope: "email",
      cleared: 3,
    });
    const remaining = keys();
    expect(remaining).not.toContain("login:email:jane@example.com");
    expect(remaining).not.toContain("forgot:email:Jane@Example.com");
    expect(remaining).not.toContain("resend:email:jane@example.com");
    expect(remaining).toContain("login:email:other@example.com");
    expect(remaining).toHaveLength(8);
    expect(rateLimits.clearAuthAttempts("email", "nobody@example.com")).toEqual({
      scope: "email",
      cleared: 0,
    });
    expect(rateLimits.clearAuthAttempts("email", "")).toEqual({ scope: "email", cleared: 0 });
  });

  it("clears an exact IP or an IP prefix / CIDR across IP-limited keys", () => {
    expect(rateLimits.clearAuthAttempts("ip", "203.0.113.42")).toEqual({
      scope: "ip",
      cleared: 2,
    });
    expect(keys()).toContain("signup:ip:203.0.113.99");
    expect(keys()).toContain("login:ip:198.51.100.7");

    seedKeys();
    expect(rateLimits.clearAuthAttempts("ip", "203.0.113.0/24")).toEqual({
      scope: "ip",
      cleared: 3,
    });
    expect(keys().filter((key) => key.startsWith("login:ip:"))).toEqual(["login:ip:198.51.100.7"]);

    seedKeys();
    expect(rateLimits.clearAuthAttempts("ip", "203.0.113")).toEqual({
      scope: "ip",
      cleared: 3,
    });
    expect(rateLimits.clearAuthAttempts("ip", "")).toEqual({ scope: "ip", cleared: 0 });
  });

  it("matches IPv6 prefixes and ignores non-matching values", () => {
    client.systemDb
      .insert(schema.authAttempts)
      .values([
        { key: "login:ip:2001:db8:abcd::1", count: 30, windowStart: NOW },
        { key: "login:ip:2001:db8:ffff::1", count: 30, windowStart: NOW },
      ])
      .run();
    expect(rateLimits.clearAuthAttempts("ip", "2001:db8:abcd::/48")).toEqual({
      scope: "ip",
      cleared: 1,
    });
    expect(keys()).toContain("login:ip:2001:db8:ffff::1");
    expect(rateLimits.clearAuthAttempts("ip", "not-an-ip")).toEqual({ scope: "ip", cleared: 0 });
  });

  it("clears all keys at once for scope all", () => {
    expect(rateLimits.clearAuthAttempts("all")).toEqual({ scope: "all", cleared: 11 });
    expect(keys()).toEqual([]);
  });
});

describe("key descriptions and limits", () => {
  it("describes keys with masked subjects and inferred limits, never raw values", () => {
    const email = rateLimits.describeAuthAttemptKey("login:email:jane@example.com");
    expect(email).toMatchObject({
      category: "login:email",
      subject: "j***@example.com",
      limit: 10,
      kind: "email",
    });
    const ip = rateLimits.describeAuthAttemptKey("login:ip:203.0.113.42");
    expect(ip).toMatchObject({
      category: "login:ip",
      subject: "203.0.113.0/24",
      limit: 30,
      kind: "ip",
    });
    const signup = rateLimits.describeAuthAttemptKey("signup:ip:198.51.100.7");
    expect(signup).toMatchObject({ subject: "198.51.100.0/24", limit: 5 });
    const token = rateLimits.describeAuthAttemptKey("agent:token:tok_abcdef123");
    expect(token).toMatchObject({ category: "agent:token", subject: "tok_ab…", limit: 60 });
    const proposals = rateLimits.describeAuthAttemptKey("agent:proposals:user-123");
    expect(proposals).toMatchObject({ category: "agent:proposals", limit: 20 });
    const unknown = rateLimits.describeAuthAttemptKey("weird:secret@example.com");
    expect(unknown).toEqual({
      category: "other",
      label: "Other",
      subject: "hidden",
      limit: null,
      kind: "other",
    });
    const serialized = JSON.stringify([email, ip, signup, token, proposals, unknown]);
    expect(serialized).not.toContain("jane@example.com");
    expect(serialized).not.toContain("203.0.113.42");
    expect(serialized).not.toContain("secret@example.com");
  });

  it("detects when a key reached its limit", () => {
    expect(rateLimits.isAuthAttemptAtLimit("login:email:jane@example.com", 9)).toBe(false);
    expect(rateLimits.isAuthAttemptAtLimit("login:email:jane@example.com", 10)).toBe(true);
    expect(rateLimits.isAuthAttemptAtLimit("login:ip:203.0.113.42", 30)).toBe(true);
    expect(rateLimits.isAuthAttemptAtLimit("unknown-key", 9999)).toBe(false);
    expect(
      rateLimits.describeAuthAttemptKey("login:owner:global"),
    ).toMatchObject({
      category: "login:owner",
      label: "Owner password · global",
      subject: "global",
      limit: 20,
    });
    expect(rateLimits.isAuthAttemptAtLimit("login:owner:global", 20)).toBe(true);
    expect(
      rateLimits.describeAuthAttemptKey("admin:reauth:owner-123456"),
    ).toMatchObject({
      category: "admin:reauth",
      label: "Admin re-auth · user",
      subject: "owner-…",
      limit: 5,
    });
    expect(rateLimits.isAuthAttemptAtLimit("admin:reauth:owner-123456", 5)).toBe(true);
  });

  it("clears one named key", () => {
    expect(rateLimits.clearAuthAttemptKey("login:email:jane@example.com")).toBe(true);
    expect(rateLimits.clearAuthAttemptKey("login:email:jane@example.com")).toBe(false);
    expect(keys()).not.toContain("login:email:jane@example.com");
  });
});
