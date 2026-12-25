import fs from "node:fs";
import { eq } from "drizzle-orm";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-users-actions-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "admin-users-actions-secret-0123456789abcdef";

const mockCookieStore = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    get: (name: string) => (values.has(name) ? { name, value: values.get(name) as string } : undefined),
    set: (cookie: { name: string; value: string }) => {
      values.set(cookie.name, cookie.value);
    },
    delete: (name: string) => {
      values.delete(name);
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
  headers: vi.fn(
    async () => new Headers({ host: "localhost:3000", "x-forwarded-for": "203.0.113.7" }),
  ),
}));

type ActionsModule = typeof import("./actions");
type ContextModule = typeof import("@/server/db/context");
type RecentAuthModule = typeof import("@/server/admin/recent-auth");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type ApiTokensModule = typeof import("@/server/system/api-tokens");

let actions: ActionsModule;
let context: ContextModule;
let recentAuth: RecentAuthModule;
let schema: SchemaModule;
let client: ClientModule;
let apiTokensMod: ApiTokensModule;

const OWNER = "owner-actions";
const MEMBER = "member-actions";
const TARGET = "target-actions";
const UNVERIFIED = "unverified-actions";

function createUser(
  id: string,
  email: string,
  options: { role?: "owner" | "member"; verified?: boolean } = {},
) {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      name: null,
      image: null,
      dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
      role: options.role ?? "member",
      status: "active",
      emailVerifiedAt: options.verified === false ? null : new Date(),
      sessionVersion: 0,
    })
    .run();
}

function asUser<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const userDb = context.openUserDb(id);
  return context.runWithUserDb(userDb, fn);
}

function auditRows() {
  return client.systemDb.select().from(schema.adminAudit).all();
}

async function grantRecentAuth(actorId: string) {
  const token = await recentAuth.signRecentAuthToken(actorId);
  if (!token) throw new Error("failed to sign recent auth");
  mockCookieStore.values.set(recentAuth.ADMIN_REAUTH_COOKIE, token);
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  actions = await import("./actions");
  context = await import("@/server/db/context");
  recentAuth = await import("@/server/admin/recent-auth");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  apiTokensMod = await import("@/server/system/api-tokens");
});

beforeEach(() => {
  context.closeAllUserDbs();
  mockCookieStore.values.clear();
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.apiTokens).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.users).run();
  createUser(OWNER, "owner-actions@example.com", { role: "owner" });
  createUser(MEMBER, "member-actions@example.com");
  createUser(TARGET, "target-actions@example.com");
  createUser(UNVERIFIED, "unverified-actions@example.com", { verified: false });
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin user actions", () => {
  it("lets the owner run every control and audits each write", async () => {
    client.systemDb
      .insert(schema.userCredentials)
      .values({ userId: TARGET, passwordHash: "hash" })
      .run();
    const token = apiTokensMod.createApiToken({
      userId: TARGET,
      name: "CLI",
      scopes: ["tasks:read"],
    });

    expect(await asUser(OWNER, () => actions.disableUserAction({ userId: TARGET }))).toEqual({ ok: true });
    expect(await asUser(OWNER, () => actions.enableUserAction({ userId: TARGET }))).toEqual({ ok: true });
    expect(await asUser(OWNER, () => actions.signOutEverywhereAction({ userId: TARGET }))).toEqual({
      ok: true,
    });
    expect(
      await asUser(OWNER, () => actions.resendUserVerificationAction({ userId: UNVERIFIED })),
    ).toEqual({ ok: true });
    expect(
      await asUser(OWNER, () => actions.sendUserPasswordResetAction({ userId: TARGET })),
    ).toEqual({ ok: true });
    expect(
      await asUser(OWNER, () =>
        actions.revokeUserApiTokenAction({ userId: TARGET, tokenId: token.row.id }),
      ),
    ).toEqual({ ok: true });
    const token2 = apiTokensMod.createApiToken({
      userId: TARGET,
      name: "Second",
      scopes: ["tasks:write"],
    });
    expect(await asUser(OWNER, () => actions.revokeAllUserApiTokensAction({ userId: TARGET }))).toEqual(
      { ok: true },
    );
    expect(token2.row.id).toBeTruthy();
    expect(
      await asUser(OWNER, () => actions.setUserAgentAutoApplyOffAction({ userId: TARGET, off: true })),
    ).toEqual({ ok: true });
    expect(
      await asUser(OWNER, () => actions.setUserAgentAutoApplyOffAction({ userId: TARGET, off: false })),
    ).toEqual({ ok: true });
    expect(
      await asUser(OWNER, () => actions.setUserAgentDailyCapAction({ userId: TARGET, dailyCap: 8 })),
    ).toEqual({ ok: true });
    expect(
      await asUser(OWNER, () => actions.setUserAgentDailyCapAction({ userId: TARGET, dailyCap: null })),
    ).toEqual({ ok: true });

    await grantRecentAuth(OWNER);
    expect(
      await asUser(OWNER, () =>
        actions.deleteUserAction({ userId: UNVERIFIED, confirmEmail: "unverified-actions@example.com" }),
      ),
    ).toEqual({ ok: true });

    const audit = auditRows();
    const actionNames = audit.map((row) => row.action);
    for (const expected of [
      "user.disable",
      "user.enable",
      "user.sign_out_everywhere",
      "user.resend_verification",
      "user.send_password_reset",
      "user.revoke_api_token",
      "user.revoke_all_api_tokens",
      "user.agent_auto_apply",
      "user.agent_daily_cap",
      "user.delete",
    ]) {
      expect(actionNames).toContain(expected);
    }
    expect(audit.every((row) => row.actorId === OWNER && row.targetType === "user")).toBe(true);
    expect(audit.some((row) => row.ipTrunc === "203.0.113.0/24")).toBe(true);
  });

  it("refuses a member through the guard without writing anything", async () => {
    const results = await asUser(MEMBER, async () => [
      await actions.disableUserAction({ userId: TARGET }),
      await actions.enableUserAction({ userId: TARGET }),
      await actions.signOutEverywhereAction({ userId: TARGET }),
      await actions.resendUserVerificationAction({ userId: UNVERIFIED }),
      await actions.sendUserPasswordResetAction({ userId: TARGET }),
      await actions.revokeAllUserApiTokensAction({ userId: TARGET }),
      await actions.setUserAgentAutoApplyOffAction({ userId: TARGET, off: true }),
      await actions.setUserAgentDailyCapAction({ userId: TARGET, dailyCap: 5 }),
      await actions.deleteUserAction({ userId: TARGET, confirmEmail: "target-actions@example.com" }),
    ]);
    for (const result of results) expect(result).toEqual({ error: "Not found." });
    expect(auditRows()).toHaveLength(0);
    const target = client.systemDb
      .select()
      .from(schema.users)
      .all()
      .find((row) => row.id === TARGET);
    expect(target?.status).toBe("active");
  });

  it("refuses self-targeting controls", async () => {
    expect(await asUser(OWNER, () => actions.disableUserAction({ userId: OWNER }))).toEqual({
      error: "You can't change your own account here.",
    });
    expect(await asUser(OWNER, () => actions.signOutEverywhereAction({ userId: OWNER }))).toEqual({
      error: "You can't change your own account here.",
    });
    expect(
      await asUser(OWNER, () => actions.setUserAgentAutoApplyOffAction({ userId: OWNER, off: true })),
    ).toEqual({ error: "You can't change your own account here." });
    expect(
      await asUser(OWNER, () => actions.deleteUserAction({ userId: OWNER, confirmEmail: "owner-actions@example.com" })),
    ).toEqual({ error: "You can't change your own account here." });
    expect(auditRows()).toHaveLength(0);
  });

  it("validates inputs with zod", async () => {
    expect(await asUser(OWNER, () => actions.disableUserAction({ userId: "" }))).toMatchObject({
      error: expect.any(String),
    });
    expect(
      await asUser(OWNER, () => actions.setUserAgentDailyCapAction({ userId: TARGET, dailyCap: 0 })),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await asUser(OWNER, () => actions.setUserAgentDailyCapAction({ userId: TARGET, dailyCap: 1.5 })),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await asUser(OWNER, () =>
        actions.setUserAgentAutoApplyOffAction({ userId: TARGET, off: "yes" as never }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await asUser(OWNER, () => actions.revokeUserApiTokenAction({ userId: TARGET, tokenId: "" })),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await asUser(OWNER, () =>
        actions.deleteUserAction({ userId: TARGET, confirmEmail: "x".repeat(300) }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(auditRows()).toHaveLength(0);
  });

  it("requires recent auth for delete and enforces typed email confirmation", async () => {
    expect(
      await asUser(OWNER, () =>
        actions.deleteUserAction({ userId: TARGET, confirmEmail: "target-actions@example.com" }),
      ),
    ).toEqual({ error: "Confirm it's you again to delete this account." });

    await grantRecentAuth(OWNER);
    expect(
      await asUser(OWNER, () =>
        actions.deleteUserAction({ userId: TARGET, confirmEmail: "wrong@example.com" }),
      ),
    ).toEqual({ error: "That email doesn't match this user." });
    expect(
      await asUser(OWNER, () =>
        actions.deleteUserAction({ userId: TARGET, confirmEmail: "target-actions@example.com" }),
      ),
    ).toEqual({ ok: true });
    expect(
      client.systemDb
        .select()
        .from(schema.users)
        .all()
        .some((row) => row.id === TARGET),
    ).toBe(false);
  });
});

describe("cancelScheduledDeletionAction", () => {
  it("requires recent auth and lets only the owner cancel a scheduled deletion", async () => {
    client.systemDb
      .update(schema.users)
      .set({ deletionScheduledAt: new Date(Date.now() + 60 * 60 * 1000) })
      .where(eq(schema.users.id, TARGET))
      .run();
    expect(
      await asUser(MEMBER, () => actions.cancelScheduledDeletionAction({ userId: TARGET })),
    ).toEqual({ error: "Not found." });
    expect(
      await asUser(OWNER, () => actions.cancelScheduledDeletionAction({ userId: TARGET })),
    ).toEqual({ error: "Confirm it's you again to cancel this deletion." });

    await grantRecentAuth(OWNER);
    expect(
      await asUser(OWNER, () => actions.cancelScheduledDeletionAction({ userId: TARGET })),
    ).toEqual({ ok: true });
    expect(auditRows().filter((row) => row.action === "user.deletion_cancel")).toHaveLength(1);
    expect(
      await asUser(OWNER, () => actions.cancelScheduledDeletionAction({ userId: TARGET })),
    ).toEqual({ error: "This account doesn't have a scheduled deletion." });
  });
});
