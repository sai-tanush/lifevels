import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-reauth-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "admin-reauth-test-secret-0123456789abcdef";
process.env.APP_PASSWORD = "configured-owner-password";
delete process.env.APP_PASSWORD_HASH;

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
        "x-forwarded-for": "203.0.113.9",
        "x-forwarded-proto": "http",
      }),
  ),
  cookies: vi.fn(async () => mockCookieStore),
}));

type ReauthModule = typeof import("./admin-reauth");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");
type ContextModule = typeof import("@/server/db/context");
type CredentialsModule = typeof import("@/server/system/credentials");
type RecentAuthModule = typeof import("@/server/admin/recent-auth");

let reauthAction: ReauthModule["reauthAction"];
let client: ClientModule;
let schema: SchemaModule;
let context: ContextModule;
let credentials: CredentialsModule;
let recentAuth: RecentAuthModule;
let userDb: ReturnType<ContextModule["openUserDb"]>;

const OWNER = "owner-reauth-test";
const STORED_PASSWORD = "stored-account-password";
const OWNER_PASSWORD = "configured-owner-password";
const RATE_LIMITED = "Too many tries. Wait a few minutes and try again.";

function form(password: string): FormData {
  const data = new FormData();
  data.set("password", password);
  return data;
}

function runReauth(password: string) {
  return context.runWithUserDb(userDb, () =>
    reauthAction(undefined, form(password)),
  );
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  ({ reauthAction } = await import("./admin-reauth"));
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
  context = await import("@/server/db/context");
  credentials = await import("@/server/system/credentials");
  recentAuth = await import("@/server/admin/recent-auth");
});

beforeEach(() => {
  context.closeAllUserDbs();
  mockCookieStore.values.clear();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.users).run();
  client.systemDb
    .insert(schema.users)
    .values({
      id: OWNER,
      email: "owner-reauth@example.com",
      name: null,
      image: null,
      dbPath: path.join(tmpDir, "owner.db"),
      role: "owner",
      status: "active",
      emailVerifiedAt: new Date(),
      sessionVersion: 0,
    })
    .run();
  userDb = context.openUserDb(OWNER);
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin re-auth", () => {
  it("confirms a stored account password and records the recent-auth cookie", async () => {
    await credentials.setPasswordCredential(OWNER, STORED_PASSWORD);
    expect(await runReauth(STORED_PASSWORD)).toEqual({ ok: true });
    expect(mockCookieStore.values.has(recentAuth.ADMIN_REAUTH_COOKIE)).toBe(true);
    const audits = client.systemDb.select().from(schema.adminAudit).all();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorId: OWNER,
      action: "admin.reauth",
      targetId: OWNER,
    });

    mockCookieStore.values.clear();
    expect(await runReauth("not-the-stored-password")).toEqual({
      error: "That password is not right.",
    });
    expect(mockCookieStore.values.has(recentAuth.ADMIN_REAUTH_COOKIE)).toBe(false);
  }, 30000);

  it("confirms the configured owner password when no credential is stored", async () => {
    expect(credentials.hasPasswordCredential(OWNER)).toBe(false);
    expect(await runReauth(OWNER_PASSWORD)).toEqual({ ok: true });
    expect(mockCookieStore.values.has(recentAuth.ADMIN_REAUTH_COOKIE)).toBe(true);

    mockCookieStore.values.clear();
    expect(await runReauth("not-the-owner-password")).toEqual({
      error: "That password is not right.",
    });
    expect(mockCookieStore.values.has(recentAuth.ADMIN_REAUTH_COOKIE)).toBe(false);
  }, 30000);

  it("rate limits five wrong stored passwords per owner and does not count successes", async () => {
    await credentials.setPasswordCredential(OWNER, STORED_PASSWORD);
    for (let index = 0; index < 4; index += 1) {
      expect(await runReauth("wrong-password")).toEqual({
        error: "That password is not right.",
      });
    }
    expect(await runReauth(STORED_PASSWORD)).toEqual({ ok: true });

    expect(await runReauth("wrong-password")).toEqual({
      error: "That password is not right.",
    });
    expect(await runReauth(STORED_PASSWORD)).toEqual({ error: RATE_LIMITED });
    expect(await runReauth("wrong-password")).toEqual({ error: RATE_LIMITED });
  }, 30000);

  it("rate limits five wrong configured owner passwords and blocks the correct one after", async () => {
    for (let index = 0; index < 5; index += 1) {
      expect(await runReauth("wrong-password")).toEqual({
        error: "That password is not right.",
      });
    }
    expect(await runReauth(OWNER_PASSWORD)).toEqual({ error: RATE_LIMITED });
  }, 30000);
});
