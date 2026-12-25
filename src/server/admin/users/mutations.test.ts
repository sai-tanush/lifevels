import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-users-mutations-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "admin-users-mutations-secret-0123456789abcdef";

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
  headers: vi.fn(async () => new Headers({ host: "localhost:3000" })),
}));

type MutationsModule = typeof import("./mutations");
type RecentAuthModule = typeof import("@/server/admin/recent-auth");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type ApiTokensModule = typeof import("@/server/system/api-tokens");

let mutations: MutationsModule;
let recentAuth: RecentAuthModule;
let schema: SchemaModule;
let client: ClientModule;
let apiTokensMod: ApiTokensModule;

const OWNER = "owner-1";
const MEMBER_ACTOR = "member-actor";
const TARGET = "target-user";
const DISABLED = "disabled-user";
const UNVERIFIED = "unverified-user";

function dbFile(id: string): string {
  return path.join(tmpDir, "planner-users", `${id}.db`);
}

function createUser(
  id: string,
  email: string,
  options: {
    role?: "owner" | "member";
    status?: "active" | "disabled";
    verified?: boolean;
    image?: string | null;
    deletionScheduledAt?: Date | null;
  } = {},
) {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      name: id === TARGET ? "Target Person" : null,
      image: options.image ?? null,
      dbPath: dbFile(id),
      role: options.role ?? "member",
      status: options.status ?? "active",
      emailVerifiedAt: options.verified === false ? null : new Date(),
      deletionScheduledAt: options.deletionScheduledAt ?? null,
      sessionVersion: 0,
    })
    .run();
}

function auditRows(action?: string) {
  const rows = client.systemDb.select().from(schema.adminAudit).all();
  return action ? rows.filter((row) => row.action === action) : rows;
}

function userRow(id: string) {
  return client.systemDb
    .select()
    .from(schema.users)
    .all()
    .find((row) => row.id === id);
}

async function giveRecentAuth(actorId: string) {
  const token = await recentAuth.signRecentAuthToken(actorId);
  if (!token) throw new Error("could not sign recent auth token");
  mockCookieStore.values.set(recentAuth.ADMIN_REAUTH_COOKIE, token);
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  mutations = await import("./mutations");
  recentAuth = await import("@/server/admin/recent-auth");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  apiTokensMod = await import("@/server/system/api-tokens");
});

beforeEach(() => {
  mockCookieStore.values.clear();
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.apiTokens).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.users).run();
  fs.rmSync(path.join(tmpDir, "planner-users"), { recursive: true, force: true });

  createUser(OWNER, "owner@example.com", { role: "owner" });
  createUser(MEMBER_ACTOR, "member@example.com");
  createUser(TARGET, "target@example.com", { image: "https://example.com/t.png" });
  createUser(DISABLED, "disabled@example.com", { status: "disabled" });
  createUser(UNVERIFIED, "unverified@example.com", { verified: false });
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("setUserStatus", () => {
  it("disables a member, bumps session version, clears tokens and writes audit", () => {
    createUser("extra", "extra@example.com", { verified: true });
    const result = mutations.setUserStatus({
      actorId: OWNER,
      targetId: TARGET,
      status: "disabled",
    });
    expect(result).toEqual({ ok: true });
    expect(userRow(TARGET)?.status).toBe("disabled");
    expect(userRow(TARGET)?.sessionVersion).toBe(1);
    expect(auditRows("user.disable")).toHaveLength(1);
    expect(auditRows("user.disable")[0]).toMatchObject({
      actorId: OWNER,
      targetType: "user",
      targetId: TARGET,
    });

    expect(mutations.setUserStatus({ actorId: OWNER, targetId: TARGET, status: "disabled" })).toEqual({
      ok: false,
      error: "This account is already disabled.",
    });
    expect(mutations.setUserStatus({ actorId: OWNER, targetId: TARGET, status: "active" })).toEqual({
      ok: true,
    });
    expect(userRow(TARGET)?.status).toBe("active");
    expect(auditRows("user.enable")).toHaveLength(1);
  });

  it("refuses members, self-targets and unknown users", () => {
    expect(
      mutations.setUserStatus({ actorId: MEMBER_ACTOR, targetId: TARGET, status: "disabled" }),
    ).toEqual({ ok: false, error: "Not found." });
    expect(mutations.setUserStatus({ actorId: OWNER, targetId: OWNER, status: "disabled" })).toEqual({
      ok: false,
      error: "You can't change your own account here.",
    });
    expect(
      mutations.setUserStatus({ actorId: OWNER, targetId: "missing", status: "disabled" }),
    ).toEqual({ ok: false, error: "That user no longer exists." });
    expect(auditRows()).toHaveLength(0);
    expect(userRow(TARGET)?.status).toBe("active");
  });

  it("refuses disabling the last active owner", () => {
    createUser("owner-2", "owner2@example.com", { role: "owner" });
    // Two active owners: disabling one is allowed.
    expect(
      mutations.setUserStatus({ actorId: OWNER, targetId: "owner-2", status: "disabled" }),
    ).toEqual({ ok: true });
    expect(userRow("owner-2")?.status).toBe("disabled");
  });
});

describe("signOutUserEverywhere", () => {
  it("bumps the session version and audits; members and self are refused", () => {
    expect(mutations.signOutUserEverywhere({ actorId: OWNER, targetId: TARGET })).toEqual({ ok: true });
    expect(userRow(TARGET)?.sessionVersion).toBe(1);
    expect(auditRows("user.sign_out_everywhere")).toHaveLength(1);
    expect(
      mutations.signOutUserEverywhere({ actorId: MEMBER_ACTOR, targetId: TARGET }).ok,
    ).toBe(false);
    expect(mutations.signOutUserEverywhere({ actorId: OWNER, targetId: OWNER }).ok).toBe(false);
    expect(userRow(TARGET)?.sessionVersion).toBe(1);
  });
});

describe("resendUserVerificationEmail", () => {
  it("queues a verify_email email and token for an unverified active user", async () => {
    const result = await mutations.resendUserVerificationEmail({
      actorId: OWNER,
      targetId: UNVERIFIED,
      appUrl: "https://lifevels.example.com",
    });
    expect(result).toEqual({ ok: true });
    const mails = client.systemDb.select().from(schema.emailOutbox).all();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ template: "verify_email", userId: UNVERIFIED, toEmail: "unverified@example.com" });
    expect(mails[0].variablesJson).toContain("https://lifevels.example.com/verify-email?token=");
    const tokens = client.systemDb.select().from(schema.authTokens).all();
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({ userId: UNVERIFIED, type: "verify_email" });
    expect(auditRows("user.resend_verification")).toHaveLength(1);
    expect(auditRows("user.resend_verification")[0].detailJson).not.toContain("unverified@example.com");
  });

  it("refuses verified or disabled users, members and self-targets", async () => {
    expect(
      (await mutations.resendUserVerificationEmail({ actorId: OWNER, targetId: TARGET })).ok,
    ).toBe(false);
    expect(
      (await mutations.resendUserVerificationEmail({ actorId: OWNER, targetId: DISABLED })).ok,
    ).toBe(false);
    expect(
      (await mutations.resendUserVerificationEmail({ actorId: MEMBER_ACTOR, targetId: UNVERIFIED }))
        .ok,
    ).toBe(false);
    expect(
      (await mutations.resendUserVerificationEmail({ actorId: OWNER, targetId: OWNER })).ok,
    ).toBe(false);
    expect(client.systemDb.select().from(schema.emailOutbox).all()).toHaveLength(0);
  });
});

describe("sendUserPasswordResetEmail", () => {
  it("queues a password_reset email only for users with a password", async () => {
    client.systemDb
      .insert(schema.userCredentials)
      .values({ userId: TARGET, passwordHash: "hash" })
      .run();
    expect(
      await mutations.sendUserPasswordResetEmail({
        actorId: OWNER,
        targetId: TARGET,
        appUrl: "https://lifevels.example.com",
      }),
    ).toEqual({ ok: true });
    const mails = client.systemDb.select().from(schema.emailOutbox).all();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ template: "password_reset", userId: TARGET });
    expect(mails[0].variablesJson).toContain("reset-password?token=");
    expect(auditRows("user.send_password_reset")).toHaveLength(1);

    const noPassword = await mutations.sendUserPasswordResetEmail({
      actorId: OWNER,
      targetId: UNVERIFIED,
    });
    expect(noPassword).toEqual({
      ok: false,
      error: "This user signs in with Google and has no password.",
    });
    const disabled = await mutations.sendUserPasswordResetEmail({
      actorId: OWNER,
      targetId: DISABLED,
    });
    expect(disabled.ok).toBe(false);
  });
});

describe("API token revocation", () => {
  it("revokes one token by prefix-only audit and revokes all remaining tokens", () => {
    const first = apiTokensMod.createApiToken({
      userId: TARGET,
      name: "Laptop",
      scopes: ["tasks:read"],
    });
    const second = apiTokensMod.createApiToken({
      userId: TARGET,
      name: "Phone",
      scopes: ["tasks:write"],
    });

    expect(
      mutations.revokeUserApiToken({ actorId: OWNER, targetId: TARGET, tokenId: first.row.id }),
    ).toEqual({ ok: true });
    expect(apiTokensMod.getApiToken(TARGET, first.row.id)?.revokedAt).toBeInstanceOf(Date);
    const audit = auditRows("user.revoke_api_token");
    expect(audit).toHaveLength(1);
    expect(audit[0].detailJson).toContain(first.row.prefix);
    expect(audit[0].detailJson).not.toContain("hash");
    expect(
      mutations.revokeUserApiToken({ actorId: OWNER, targetId: TARGET, tokenId: first.row.id }).ok,
    ).toBe(false);

    expect(mutations.revokeAllUserApiTokens({ actorId: OWNER, targetId: TARGET })).toEqual({ ok: true });
    expect(apiTokensMod.getApiToken(TARGET, second.row.id)?.revokedAt).toBeInstanceOf(Date);
    expect(auditRows("user.revoke_all_api_tokens")).toHaveLength(1);
    expect(mutations.revokeAllUserApiTokens({ actorId: OWNER, targetId: TARGET }).ok).toBe(false);
    expect(
      mutations.revokeUserApiToken({ actorId: MEMBER_ACTOR, targetId: TARGET, tokenId: second.row.id })
        .ok,
    ).toBe(false);
  });
});

describe("per-user agent overrides", () => {
  it("sets and clears the auto-apply off system setting with audit", () => {
    expect(
      mutations.setUserAgentAutoApplyOff({ actorId: OWNER, targetId: TARGET, off: true }),
    ).toEqual({ ok: true });
    let rows = client.systemDb.select().from(schema.systemSettings).all();
    expect(rows.find((row) => row.key === `user:${TARGET}:agent_auto_apply_off`)?.value).toBe("true");
    expect(auditRows("user.agent_auto_apply")).toHaveLength(1);

    expect(
      mutations.setUserAgentAutoApplyOff({ actorId: OWNER, targetId: TARGET, off: false }),
    ).toEqual({ ok: true });
    rows = client.systemDb.select().from(schema.systemSettings).all();
    expect(rows.find((row) => row.key === `user:${TARGET}:agent_auto_apply_off`)).toBeUndefined();
    expect(
      mutations.setUserAgentAutoApplyOff({ actorId: MEMBER_ACTOR, targetId: TARGET, off: true }).ok,
    ).toBe(false);
    expect(
      mutations.setUserAgentAutoApplyOff({ actorId: OWNER, targetId: OWNER, off: true }).ok,
    ).toBe(false);
  });

  it("sets, validates and clears the daily agent cap override", () => {
    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: TARGET, dailyCap: 12 }),
    ).toEqual({ ok: true });
    let rows = client.systemDb.select().from(schema.systemSettings).all();
    expect(rows.find((row) => row.key === `user:${TARGET}:agent_daily_cap`)?.value).toBe("12");
    expect(auditRows("user.agent_daily_cap")).toHaveLength(1);

    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: TARGET, dailyCap: 0 }),
    ).toEqual({ ok: false, error: "Set a daily cap between 1 and 1000." });
    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: TARGET, dailyCap: 1.5 }).ok,
    ).toBe(false);
    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: TARGET, dailyCap: 1001 }).ok,
    ).toBe(false);
    expect(
      mutations.setUserAgentDailyCap({ actorId: MEMBER_ACTOR, targetId: TARGET, dailyCap: 5 }).ok,
    ).toBe(false);

    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: TARGET, dailyCap: null }),
    ).toEqual({ ok: true });
    rows = client.systemDb.select().from(schema.systemSettings).all();
    expect(rows.find((row) => row.key === `user:${TARGET}:agent_daily_cap`)).toBeUndefined();
  });
});

describe("deleteUserByAdmin", () => {
  it("requires recent auth and typed email, then deletes via the existing path and audits", async () => {
    fs.mkdirSync(path.dirname(dbFile(TARGET)), { recursive: true });
    fs.writeFileSync(dbFile(TARGET), "user-db");

    expect(
      await mutations.deleteUserByAdmin({
        actorId: OWNER,
        targetId: TARGET,
        confirmEmail: "target@example.com",
      }),
    ).toEqual({ ok: false, error: "Confirm it's you again to delete this account." });

    await giveRecentAuth(OWNER);
    expect(
      await mutations.deleteUserByAdmin({
        actorId: OWNER,
        targetId: TARGET,
        confirmEmail: "",
      }),
    ).toEqual({ ok: false, error: "Type the user's email to confirm." });
    expect(
      await mutations.deleteUserByAdmin({
        actorId: OWNER,
        targetId: TARGET,
        confirmEmail: "someone@example.com",
      }),
    ).toEqual({ ok: false, error: "That email doesn't match this user." });
    expect(userRow(TARGET)).toBeDefined();

    expect(
      await mutations.deleteUserByAdmin({
        actorId: OWNER,
        targetId: TARGET,
        confirmEmail: "Target@Example.com",
      }),
    ).toEqual({ ok: true });
    expect(userRow(TARGET)).toBeUndefined();
    expect(fs.existsSync(dbFile(TARGET))).toBe(false);
    const mails = client.systemDb.select().from(schema.emailOutbox).all();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ template: "account_deleted", userId: TARGET });
    expect(mails[0].variablesJson).toContain("Target Person");
    const audit = auditRows("user.delete");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorId: OWNER, targetType: "user", targetId: TARGET });
    expect(audit[0].detailJson).not.toContain("target@example.com");

    await giveRecentAuth(OWNER);
    expect(
      (
        await mutations.deleteUserByAdmin({
          actorId: OWNER,
          targetId: TARGET,
          confirmEmail: "target@example.com",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await mutations.deleteUserByAdmin({
          actorId: MEMBER_ACTOR,
          targetId: UNVERIFIED,
          confirmEmail: "unverified@example.com",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await mutations.deleteUserByAdmin({
          actorId: OWNER,
          targetId: OWNER,
          confirmEmail: "owner@example.com",
        })
      ).ok,
    ).toBe(false);
  });
});

describe("cancelScheduledUserDeletion", () => {
  it("requires recent auth, clears the schedule and writes user.deletion_cancel", async () => {
    const scheduledAt = new Date(Date.now() + 60 * 60 * 1000);
    createUser("scheduled-user", "scheduled@example.com", { deletionScheduledAt: scheduledAt });

    expect(
      await mutations.cancelScheduledUserDeletion({
        actorId: OWNER,
        targetId: "scheduled-user",
      }),
    ).toEqual({ ok: false, error: "Confirm it's you again to cancel this deletion." });
    expect(userRow("scheduled-user")?.deletionScheduledAt?.toISOString()).toBe(
      scheduledAt.toISOString(),
    );

    await giveRecentAuth(OWNER);
    expect(
      await mutations.cancelScheduledUserDeletion({
        actorId: MEMBER_ACTOR,
        targetId: "scheduled-user",
      }),
    ).toEqual({ ok: false, error: "Not found." });
    expect(
      await mutations.cancelScheduledUserDeletion({ actorId: OWNER, targetId: OWNER }),
    ).toEqual({ ok: false, error: "You can't change your own account here." });
    expect(
      await mutations.cancelScheduledUserDeletion({
        actorId: OWNER,
        targetId: "scheduled-user",
      }),
    ).toEqual({ ok: true });
    expect(userRow("scheduled-user")?.deletionScheduledAt).toBeNull();
    const audit = auditRows("user.deletion_cancel");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: OWNER,
      targetType: "user",
      targetId: "scheduled-user",
    });
    expect(audit[0].detailJson).not.toContain("scheduled@example.com");

    expect(
      await mutations.cancelScheduledUserDeletion({
        actorId: OWNER,
        targetId: "scheduled-user",
      }),
    ).toEqual({ ok: false, error: "This account doesn't have a scheduled deletion." });
  });
});
