import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-login-events-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type LoginEventsModule = typeof import("./login-events");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let events: LoginEventsModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  events = await import("./login-events");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  client.systemDb.delete(schema.loginEvents).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("truncateIp", () => {
  it("keeps only a /24 for IPv4 and /48 for IPv6", () => {
    expect(events.truncateIp("203.0.113.42")).toBe("203.0.113.0/24");
    expect(events.truncateIp("203.0.113.42:5678")).toBe("203.0.113.0/24");
    expect(events.truncateIp("::ffff:198.51.100.7")).toBe("198.51.100.0/24");
    expect(events.truncateIp("2001:db8:abcd:12:3456::1")).toBe("2001:db8:abcd::/48");
    expect(events.truncateIp("[2001:db8:abcd::1]:443")).toBe("2001:db8:abcd::/48");
    expect(events.truncateIp("::1")).toBe("::/48");
  });

  it("never keeps unrecognised or missing values", () => {
    expect(events.truncateIp("")).toBeNull();
    expect(events.truncateIp("unknown")).toBeNull();
    expect(events.truncateIp("not-an-ip")).toBeNull();
    expect(events.truncateIp("999.1.2.3")).toBeNull();
  });
});

describe("user agent family", () => {
  it("classifies Chrome, Safari, Firefox, Edge and Other with a mobile flag", () => {
    const iphone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
    const chrome =
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    const edge =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0";
    const firefox = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0";
    expect(events.uaFamily(iphone)).toBe("Safari");
    expect(events.describeUserAgent(iphone)).toBe("Safari mobile");
    expect(events.describeUserAgent(chrome)).toBe("Chrome desktop");
    expect(events.describeUserAgent(edge)).toBe("Edge desktop");
    expect(events.describeUserAgent(firefox)).toBe("Firefox desktop");
    expect(events.describeUserAgent("curl/8.0")).toBe("Other desktop");
    expect(events.describeUserAgent(null)).toBe("Other desktop");
  });
});

describe("recordLoginEvent", () => {
  it("stores only masked email, truncated IP and UA family", () => {
    const now = new Date("2026-12-20T10:00:00Z");
    expect(
      events.recordLoginEvent({
        userId: "u1",
        email: "Jane.Doe@Example.com",
        method: "password",
        success: false,
        reason: "wrong_password",
        ip: "203.0.113.42",
        userAgent:
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        now,
      }),
    ).toBe(true);

    const rows = client.systemDb.select().from(schema.loginEvents).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: "u1",
      emailMasked: "j***@example.com",
      method: "password",
      success: false,
      reason: "wrong_password",
      ipTrunc: "203.0.113.0/24",
      uaFamily: "Chrome desktop",
    });
    expect(JSON.stringify(rows[0])).not.toContain("203.0.113.42");
    expect(JSON.stringify(rows[0])).not.toContain("Jane.Doe");
    expect(JSON.stringify(rows[0])).not.toContain("AppleWebKit");
  });

  it("counts failed attempts in a window and lists the newest first", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000);
    events.recordLoginEvent({
      email: "old@example.com",
      method: "google",
      success: false,
      reason: "not_allowed",
      ip: "203.0.113.1",
      now: at(25 * 60),
    });
    events.recordLoginEvent({
      email: "ok@example.com",
      method: "password",
      success: true,
      reason: "ok",
      ip: "203.0.113.1",
      now: at(20),
    });
    events.recordLoginEvent({
      email: "first@example.com",
      method: "password",
      success: false,
      reason: "wrong_password",
      ip: "203.0.113.2",
      now: at(30),
    });
    events.recordLoginEvent({
      email: "second@example.com",
      method: "owner_password",
      success: false,
      reason: "rate_limited",
      ip: "203.0.113.3",
      now: at(10),
    });

    expect(events.countFailedLoginsSince(new Date(now.getTime() - 24 * 60 * 60 * 1000))).toBe(2);
    const recent = events.listRecentFailedLogins(5);
    expect(recent.map((row) => row.emailMasked)).toEqual([
      "s***@example.com",
      "f***@example.com",
      "o***@example.com",
    ]);
    expect(recent[0].reason).toBe("rate_limited");
    expect(recent[1].reason).toBe("wrong_password");
  });

  it("purges login events older than the cutoff", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    events.recordLoginEvent({
      email: "old@example.com",
      method: "password",
      success: true,
      reason: "ok",
      now: new Date(now.getTime() - 181 * 24 * 60 * 60 * 1000),
    });
    events.recordLoginEvent({
      email: "new@example.com",
      method: "password",
      success: true,
      reason: "ok",
      now,
    });
    const deleted = events.purgeLoginEventsBefore(
      new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000),
    );
    expect(deleted).toBe(1);
    expect(client.systemDb.select().from(schema.loginEvents).all().map((row) => row.emailMasked)).toEqual([
      "n***@example.com",
    ]);
  });
});
