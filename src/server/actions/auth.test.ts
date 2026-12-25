import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-login-action-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "login-action-test-secret-0123456789abcdef";
process.env.APP_PASSWORD = "owner-secret-pass";
process.env.OWNER_EMAIL = "owner@example.com";
process.env.SIGNUP_MODE = "open";
delete process.env.APP_PASSWORD_HASH;

const requestState = vi.hoisted(() => ({
  ip: "203.0.113.1",
  userAgent: "vitest",
}));

const mockCookieStore = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    get: (name: string) =>
      values.has(name) ? { name, value: values.get(name) as string } : undefined,
    set: (cookie: { name: string; value: string }) => {
      values.set(cookie.name, cookie.value);
    },
    delete: (name: string) => {
      values.delete(name);
    },
  };
});

vi.mock("next/headers", () => ({
  headers: vi.fn(
    async () =>
      new Headers({
        host: "localhost:3000",
        "x-forwarded-for": requestState.ip,
        "x-forwarded-proto": "http",
        "user-agent": requestState.userAgent,
      }),
  ),
  cookies: vi.fn(async () => mockCookieStore),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

type AuthModule = typeof import("./auth");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");

let auth: AuthModule;
let client: ClientModule;
let schema: SchemaModule;

const OWNER_PASSWORD = "owner-secret-pass";
const WRONG_PASSWORD = "not-the-owner-password";
const GLOBAL_KEY = "login:owner:global";

type AttemptResult = { error?: string; redirected?: string };

function form(password: string): FormData {
  const data = new FormData();
  data.set("password", password);
  return data;
}

async function attempt(password: string, ip: string): Promise<AttemptResult> {
  requestState.ip = ip;
  try {
    return (await auth.loginAction(undefined, form(password))) as AttemptResult;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("REDIRECT:")) {
      return { redirected: error.message.slice("REDIRECT:".length) };
    }
    throw error;
  }
}

function globalAttemptCount(): number | null {
  const row = client.systemDb
    .select({ count: schema.authAttempts.count })
    .from(schema.authAttempts)
    .where(eq(schema.authAttempts.key, GLOBAL_KEY))
    .get();
  return row?.count ?? null;
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  auth = await import("./auth");
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
});

beforeEach(() => {
  mockCookieStore.values.clear();
  requestState.ip = "203.0.113.1";
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("owner password login rate limits", () => {
  it("blocks every owner-password attempt after 20 failures across different IPs", async () => {
    for (let index = 0; index < 20; index += 1) {
      const result = await attempt(WRONG_PASSWORD, `203.0.113.${index + 1}`);
      expect(result).toEqual({ error: "That password is not right. Try again." });
    }
    expect(globalAttemptCount()).toBe(20);

    const blockedCorrect = await attempt(OWNER_PASSWORD, "198.51.100.20");
    expect(blockedCorrect).toEqual({
      error: expect.stringMatching(/^Too many tries\. Try again in \d+ minutes?\.$/),
    });
    const blockedWrong = await attempt(WRONG_PASSWORD, "198.51.100.21");
    expect(blockedWrong).toEqual({
      error: expect.stringMatching(/^Too many tries\. Try again in \d+ minutes?\.$/),
    });
    expect(mockCookieStore.values.size).toBe(0);
    const limited = client.systemDb
      .select()
      .from(schema.loginEvents)
      .where(eq(schema.loginEvents.reason, "rate_limited"))
      .all();
    expect(limited.length).toBeGreaterThanOrEqual(2);

    const pastWindow = new Date(Date.now() - 16 * 60 * 1000);
    client.systemDb
      .update(schema.authAttempts)
      .set({ windowStart: pastWindow })
      .where(eq(schema.authAttempts.key, GLOBAL_KEY))
      .run();
    const afterWindow = await attempt(OWNER_PASSWORD, "198.51.100.22");
    expect(afterWindow.redirected).toBe("/dashboard");
  }, 30000);

  it("does not count successful owner logins against the failure budget", async () => {
    for (let index = 0; index < 19; index += 1) {
      const result = await attempt(WRONG_PASSWORD, `203.0.113.${index + 1}`);
      expect(result).toEqual({ error: "That password is not right. Try again." });
    }
    expect(globalAttemptCount()).toBe(19);

    const success = await attempt(OWNER_PASSWORD, "198.51.100.1");
    expect(success.redirected).toBe("/dashboard");
    expect(globalAttemptCount()).toBe(19);

    const twentieth = await attempt(WRONG_PASSWORD, "198.51.100.2");
    expect(twentieth).toEqual({ error: "That password is not right. Try again." });
    expect(globalAttemptCount()).toBe(20);

    const blocked = await attempt(OWNER_PASSWORD, "198.51.100.3");
    expect(blocked).toEqual({
      error: expect.stringMatching(/^Too many tries\. Try again in \d+ minutes?\.$/),
    });
  }, 30000);
});

describe("owner password sign-in and scheduled deletion", () => {
  function createOwner(deletionScheduledAt: Date | null, status: "active" | "disabled" = "active") {
    const id = "owner-scheduled";
    client.systemDb
      .insert(schema.users)
      .values({
        id,
        email: "owner@example.com",
        name: "Owner",
        image: null,
        dbPath: path.join(tmpDir, "planner.db"),
        role: "owner",
        status,
        createdAt: new Date(),
        lastLoginAt: null,
        emailVerifiedAt: new Date(),
        sessionVersion: 2,
        deletionScheduledAt,
      })
      .run();
    return id;
  }

  it("cancels a pending deletion on a successful owner sign-in", async () => {
    const id = createOwner(new Date(Date.now() + 60 * 60 * 1000));
    const result = await attempt(OWNER_PASSWORD, "198.51.100.1");
    expect(result.redirected).toBe("/dashboard?deletion=cancelled");
    const row = client.systemDb.select().from(schema.users).where(eq(schema.users.id, id)).get();
    expect(row?.deletionScheduledAt).toBeNull();
    expect(row?.status).toBe("active");
  });

  it("does not cancel on a wrong password or a disabled owner sign-in", async () => {
    const id = createOwner(new Date(Date.now() + 60 * 60 * 1000));
    expect(await attempt(WRONG_PASSWORD, "198.51.100.2")).toEqual({
      error: "That password is not right. Try again.",
    });
    expect(
      client.systemDb.select().from(schema.users).where(eq(schema.users.id, id)).get()
        ?.deletionScheduledAt,
    ).not.toBeNull();

    client.systemDb
      .update(schema.users)
      .set({ status: "disabled" })
      .where(eq(schema.users.id, id))
      .run();
    expect(await attempt(OWNER_PASSWORD, "198.51.100.3")).toEqual({
      error: "This account is disabled.",
    });
    const row = client.systemDb.select().from(schema.users).where(eq(schema.users.id, id)).get();
    expect(row?.status).toBe("disabled");
    expect(row?.deletionScheduledAt).not.toBeNull();
  });

  it("refuses a due owner sign-in without a session and logs deletion_due", async () => {
    const id = createOwner(new Date(Date.now() - 60_000));
    const result = await attempt(OWNER_PASSWORD, "198.51.100.4");
    expect(result).toEqual({ error: AUTH_MESSAGES.accountDeletionDue });
    expect(mockCookieStore.values.size).toBe(0);
    const row = client.systemDb.select().from(schema.users).where(eq(schema.users.id, id)).get();
    expect(row?.deletionScheduledAt).not.toBeNull();
    expect(row?.status).toBe("active");
    const events = client.systemDb.select().from(schema.loginEvents).all();
    expect(events.at(-1)).toMatchObject({
      success: false,
      reason: "deletion_due",
      method: "owner_password",
    });
  });

  it("keeps the wrong-password reply for a due owner account", async () => {
    const id = createOwner(new Date(Date.now() - 60_000));
    expect(await attempt(WRONG_PASSWORD, "198.51.100.5")).toEqual({
      error: "That password is not right. Try again.",
    });
    const row = client.systemDb.select().from(schema.users).where(eq(schema.users.id, id)).get();
    expect(row?.deletionScheduledAt).not.toBeNull();
  });
});
