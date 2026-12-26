import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-waitlist-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

const requestState = vi.hoisted(() => ({ ip: "203.0.113.10" }));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => {
    const headers = new Headers();
    headers.set("x-forwarded-for", requestState.ip);
    return headers;
  }),
}));

type WaitlistModule = typeof import("./waitlist");
type PublicSignupModule = typeof import("./public-signup");
type ActionsModule = typeof import("./waitlist-actions");
type SchemaModule = typeof import("./schema");
type ClientModule = typeof import("./client");
type PolicyModule = typeof import("@/server/admin/system/signup-policy");
type RateLimitsModule = typeof import("@/server/admin/system/rate-limits");

let waitlist: WaitlistModule;
let publicSignup: PublicSignupModule;
let actions: ActionsModule;
let schema: SchemaModule;
let client: ClientModule;
let policy: PolicyModule;
let rateLimits: RateLimitsModule;

function resetEnv(): void {
  delete process.env.SIGNUP_MODE;
  delete process.env.ALLOWED_EMAILS;
  delete process.env.MAX_USERS;
  delete process.env.OWNER_EMAIL;
}

function formData(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

function emails(): string[] {
  return client.systemDb
    .select({ email: schema.waitlist.email })
    .from(schema.waitlist)
    .all()
    .map((row) => row.email)
    .sort();
}

beforeAll(async () => {
  resetEnv();
  (await import("./migrate")).runSystemMigrations();
  waitlist = await import("./waitlist");
  publicSignup = await import("./public-signup");
  actions = await import("./waitlist-actions");
  schema = await import("./schema");
  client = await import("./client");
  policy = await import("@/server/admin/system/signup-policy");
  rateLimits = await import("@/server/admin/system/rate-limits");
});

beforeEach(() => {
  resetEnv();
  requestState.ip = "203.0.113.10";
  client.systemDb.delete(schema.waitlist).run();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.authAttempts).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("waitlist table and storage", () => {
  it("has the expected columns and indexes", () => {
    const columns = (
      client.systemSqlite.prepare("PRAGMA table_info(waitlist)").all() as Array<{
        name: string;
        notnull: number;
      }>
    ).map((column) => column.name);
    expect(columns).toEqual(["id", "email", "created_at", "source"]);

    const indexes = (
      client.systemSqlite.prepare("PRAGMA index_list(waitlist)").all() as Array<{
        name: string;
        unique: number;
      }>
    ).map((index) => ({ name: index.name, unique: index.unique }));
    expect(indexes).toContainEqual({ name: "waitlist_email_unique", unique: 1 });
  });

  it("stores emails lowercased with source and timestamp", () => {
    const now = new Date("2026-12-25T09:30:00Z");
    expect(
      waitlist.addWaitlistEmail({ email: "  Friend@Example.COM ", source: "Landing", now }),
    ).toEqual({ added: true });

    const rows = client.systemDb.select().from(schema.waitlist).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: "friend@example.com",
      source: "landing",
      createdAt: now,
    });
    expect(typeof rows[0].id).toBe("string");
    expect(rows[0].id.length).toBeGreaterThan(10);
  });

  it("treats duplicates as a no-op and keeps the first row", () => {
    const first = new Date("2026-12-25T09:00:00Z");
    const second = new Date("2026-12-25T10:00:00Z");
    expect(waitlist.addWaitlistEmail({ email: "dup@example.com", source: "landing", now: first })).toEqual({
      added: true,
    });
    expect(waitlist.addWaitlistEmail({ email: "DUP@Example.com", source: "footer", now: second })).toEqual({
      added: false,
    });
    const rows = client.systemDb.select().from(schema.waitlist).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].createdAt).toEqual(first);
    expect(rows[0].source).toBe("landing");
  });

  it("rejects invalid emails and sanitizes unknown sources", () => {
    expect(waitlist.addWaitlistEmail({ email: "not-an-email" })).toEqual({ added: false });
    expect(waitlist.addWaitlistEmail({ email: "" })).toEqual({ added: false });
    expect(waitlist.addWaitlistEmail({ email: "ok@example.com", source: "Bad Source!" })).toEqual({
      added: true,
    });
    expect(emails()).toEqual(["ok@example.com"]);
    expect(client.systemDb.select().from(schema.waitlist).get()?.source).toBe("landing");
  });

  it("lists entries newest first and honours the limit", () => {
    waitlist.addWaitlistEmail({
      email: "older@example.com",
      now: new Date("2026-12-24T08:00:00Z"),
    });
    waitlist.addWaitlistEmail({
      email: "newer@example.com",
      now: new Date("2026-12-25T08:00:00Z"),
    });
    waitlist.addWaitlistEmail({
      email: "middle@example.com",
      now: new Date("2026-12-24T18:00:00Z"),
    });
    expect(waitlist.listWaitlistEntries().map((entry) => entry.email)).toEqual([
      "newer@example.com",
      "middle@example.com",
      "older@example.com",
    ]);
    expect(waitlist.listWaitlistEntries(2).map((entry) => entry.email)).toEqual([
      "newer@example.com",
      "middle@example.com",
    ]);
  });
});

describe("getPublicSignupMode", () => {
  it("defaults to allowlist and follows SIGNUP_MODE", async () => {
    expect(await publicSignup.getPublicSignupMode()).toBe("allowlist");
    process.env.SIGNUP_MODE = "open";
    expect(await publicSignup.getPublicSignupMode()).toBe("open");
    process.env.SIGNUP_MODE = "allowlist";
    expect(await publicSignup.getPublicSignupMode()).toBe("allowlist");
  });

  it("uses the admin override stored in system_settings over the environment", async () => {
    process.env.SIGNUP_MODE = "open";
    policy.saveSignupPolicy({ mode: "allowlist", maxUsers: null });
    expect(await publicSignup.getPublicSignupMode()).toBe("allowlist");

    resetEnv();
    policy.saveSignupPolicy({ mode: "open", maxUsers: null });
    expect(await publicSignup.getPublicSignupMode()).toBe("open");

    policy.resetSignupPolicy();
    expect(await publicSignup.getPublicSignupMode()).toBe("allowlist");
  });
});

describe("joinWaitlist server action", () => {
  it("saves a valid email lowercased and returns the same message for duplicates", async () => {
    const first = await actions.joinWaitlist(
      undefined,
      formData({ email: "  Person@Example.com ", source: "landing" }),
    );
    expect(first).toEqual({ ok: true, message: waitlist.WAITLIST_SUCCESS_MESSAGE });
    expect(emails()).toEqual(["person@example.com"]);

    const second = await actions.joinWaitlist(
      undefined,
      formData({ email: "PERSON@example.com" }),
    );
    expect(second).toEqual(first);
    expect(emails()).toEqual(["person@example.com"]);
    expect(client.systemDb.select().from(schema.waitlist).all()[0].source).toBe("landing");
  });

  it("rejects missing and invalid emails without writing", async () => {
    const blank = await actions.joinWaitlist(undefined, formData({ email: "  " }));
    expect(blank.ok).toBeUndefined();
    expect(blank.error).toBe("Enter your email address.");

    const invalid = await actions.joinWaitlist(undefined, formData({ email: "not-an-email" }));
    expect(invalid.error).toBe("Enter a valid email address.");

    const tooLong = await actions.joinWaitlist(
      undefined,
      formData({ email: `${"a".repeat(250)}@example.com` }),
    );
    expect(tooLong.ok).toBeUndefined();
    expect(typeof tooLong.error).toBe("string");
    expect(emails()).toEqual([]);
  });

  it("refuses when sign-up mode is open and points to sign-up", async () => {
    process.env.SIGNUP_MODE = "open";
    const result = await actions.joinWaitlist(undefined, formData({ email: "person@example.com" }));
    expect(result).toEqual({
      error: waitlist.WAITLIST_OPEN_MESSAGE,
      signupOpen: true,
    });
    expect(result.error).toContain("Create an account");
    expect(emails()).toEqual([]);
  });

  it("accepts when an admin override is allowlist even if env is open", async () => {
    process.env.SIGNUP_MODE = "open";
    policy.saveSignupPolicy({ mode: "allowlist", maxUsers: null });
    const result = await actions.joinWaitlist(undefined, formData({ email: "person@example.com" }));
    expect(result).toEqual({ ok: true, message: waitlist.WAITLIST_SUCCESS_MESSAGE });
    expect(emails()).toEqual(["person@example.com"]);
  });

  it("rate limits per IP after ten requests in the window", async () => {
    for (let index = 0; index < 10; index += 1) {
      const result = await actions.joinWaitlist(
        undefined,
        formData({ email: `person${index}@example.com` }),
      );
      expect(result.ok).toBe(true);
    }
    const limited = await actions.joinWaitlist(
      undefined,
      formData({ email: "eleventh@example.com" }),
    );
    expect(limited).toEqual({ error: waitlist.WAITLIST_RATE_LIMITED_MESSAGE });
    expect(emails()).not.toContain("eleventh@example.com");

    const key = rateLimits.describeAuthAttemptKey("waitlist:ip:203.0.113.10");
    expect(key).toMatchObject({ category: "waitlist:ip", limit: 10, kind: "ip" });

    requestState.ip = "203.0.113.11";
    const otherIp = await actions.joinWaitlist(
      undefined,
      formData({ email: "eleventh@example.com" }),
    );
    expect(otherIp.ok).toBe(true);
    expect(emails()).toContain("eleventh@example.com");
  });
});
