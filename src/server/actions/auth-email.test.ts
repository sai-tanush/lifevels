import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-login-email-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "login-email-test-secret-0123456789abcdef";
process.env.EMAIL_PROVIDER = "log";
process.env.SIGNUP_MODE = "open";
process.env.DEV_MAIL_DIR = path.join(tmpDir, "dev-mail");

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
        "x-forwarded-for": "203.0.113.5",
        "x-forwarded-proto": "http",
        "user-agent": "vitest",
      }),
  ),
  cookies: vi.fn(async () => mockCookieStore),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

type ActionsModule = typeof import("./auth-email");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");
type UsersModule = typeof import("@/server/system/users");
type CredentialsModule = typeof import("@/server/system/credentials");

let actions: ActionsModule;
let client: ClientModule;
let schema: SchemaModule;
let users: UsersModule;
let credentials: CredentialsModule;

const DISABLED_MESSAGE = "This account is disabled. Contact the person who runs this Lifevels.";
const GENERIC_MESSAGE = "Email or password is wrong.";
const PASSWORD = "correct-horse-battery";

function loginForm(email: string, password: string): FormData {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  return data;
}

async function createDisabledUser(email: string): Promise<void> {
  const created = users.upsertUserOnSignIn({ email });
  if (!created.ok) throw new Error(created.reason);
  await credentials.setPasswordCredential(created.user.id, PASSWORD);
  client.systemDb
    .update(schema.users)
    .set({ status: "disabled" })
    .where(eq(schema.users.id, created.user.id))
    .run();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  actions = await import("./auth-email");
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
  users = await import("@/server/system/users");
  credentials = await import("@/server/system/credentials");
});

beforeEach(() => {
  mockCookieStore.values.clear();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.loginEvents).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("loginEmailAction disabled accounts", () => {
  it("shows the disabled message after a correct password and logs disabled", async () => {
    await createDisabledUser("disabled@example.com");
    const result = await actions.loginEmailAction(
      undefined,
      loginForm("disabled@example.com", PASSWORD),
    );
    expect(result).toEqual({ error: DISABLED_MESSAGE });
    const events = client.systemDb.select().from(schema.loginEvents).all();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      success: false,
      reason: "disabled",
      method: "password",
    });
  });

  it("keeps the generic message and logs disabled for a wrong password", async () => {
    await createDisabledUser("disabled-wrong@example.com");
    const result = await actions.loginEmailAction(
      undefined,
      loginForm("disabled-wrong@example.com", "wrong-long-password"),
    );
    expect(result).toEqual({ error: GENERIC_MESSAGE });
    const events = client.systemDb.select().from(schema.loginEvents).all();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      success: false,
      reason: "disabled",
      method: "password",
    });
  });
});

describe("loginEmailAction and scheduled deletion", () => {
  it("cancels a pending deletion and redirects with the notice flag", async () => {
    const created = users.upsertUserOnSignIn({ email: "scheduled-password@example.com" });
    if (!created.ok) throw new Error(created.reason);
    await credentials.setPasswordCredential(created.user.id, PASSWORD);
    client.systemDb
      .update(schema.users)
      .set({ deletionScheduledAt: new Date(Date.now() + 60 * 60 * 1000) })
      .where(eq(schema.users.id, created.user.id))
      .run();

    await expect(
      actions.loginEmailAction(undefined, loginForm("scheduled-password@example.com", PASSWORD)),
    ).rejects.toThrow("REDIRECT:/dashboard?deletion=cancelled");
    const row = client.systemDb
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, created.user.id))
      .get();
    expect(row?.deletionScheduledAt).toBeNull();
  });

  it("does not cancel on a wrong password", async () => {
    const created = users.upsertUserOnSignIn({ email: "scheduled-wrong@example.com" });
    if (!created.ok) throw new Error(created.reason);
    await credentials.setPasswordCredential(created.user.id, PASSWORD);
    client.systemDb
      .update(schema.users)
      .set({ deletionScheduledAt: new Date(Date.now() + 60 * 60 * 1000) })
      .where(eq(schema.users.id, created.user.id))
      .run();

    const result = await actions.loginEmailAction(
      undefined,
      loginForm("scheduled-wrong@example.com", "wrong-long-password"),
    );
    expect(result).toEqual({ error: GENERIC_MESSAGE });
    const row = client.systemDb
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, created.user.id))
      .get();
    expect(row?.deletionScheduledAt).not.toBeNull();
  });

  it("refuses a due account with the deletion message and no session", async () => {
    const created = users.upsertUserOnSignIn({ email: "due-password@example.com" });
    if (!created.ok) throw new Error(created.reason);
    await credentials.setPasswordCredential(created.user.id, PASSWORD);
    const dueAt = new Date(Date.now() - 60_000);
    client.systemDb
      .update(schema.users)
      .set({ deletionScheduledAt: dueAt })
      .where(eq(schema.users.id, created.user.id))
      .run();

    const result = await actions.loginEmailAction(
      undefined,
      loginForm("due-password@example.com", PASSWORD),
    );
    expect(result).toEqual({ error: AUTH_MESSAGES.accountDeletionDue });
    expect(mockCookieStore.values.size).toBe(0);
    const row = client.systemDb
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, created.user.id))
      .get();
    expect(row?.deletionScheduledAt?.toISOString()).toBe(dueAt.toISOString());
    const events = client.systemDb.select().from(schema.loginEvents).all();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      success: false,
      reason: "deletion_due",
      method: "password",
    });
  });

  it("keeps the generic message for a wrong password on a due account", async () => {
    const created = users.upsertUserOnSignIn({ email: "due-wrong@example.com" });
    if (!created.ok) throw new Error(created.reason);
    await credentials.setPasswordCredential(created.user.id, PASSWORD);
    client.systemDb
      .update(schema.users)
      .set({ deletionScheduledAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.users.id, created.user.id))
      .run();

    const result = await actions.loginEmailAction(
      undefined,
      loginForm("due-wrong@example.com", "wrong-long-password"),
    );
    expect(result).toEqual({ error: GENERIC_MESSAGE });
    const row = client.systemDb
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, created.user.id))
      .get();
    expect(row?.deletionScheduledAt).not.toBeNull();
    const events = client.systemDb.select().from(schema.loginEvents).all();
    expect(events[0]).toMatchObject({ success: false, reason: "wrong_password" });
  });
});
