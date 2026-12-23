import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-system-signup-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type PolicyModule = typeof import("./signup-policy");
type UsersModule = typeof import("@/server/system/users");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let policy: PolicyModule;
let users: UsersModule;
let schema: SchemaModule;
let client: ClientModule;

function resetEnv(): void {
  delete process.env.SIGNUP_MODE;
  delete process.env.MAX_USERS;
  process.env.ALLOWED_EMAILS = "";
  process.env.OWNER_EMAIL = "owner@example.com";
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  policy = await import("./signup-policy");
  users = await import("@/server/system/users");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  resetEnv();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.apiTokens).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("signup policy environment fallback", () => {
  it("uses SIGNUP_MODE, ALLOWED_EMAILS and MAX_USERS when no override exists", () => {
    process.env.SIGNUP_MODE = "allowlist";
    process.env.ALLOWED_EMAILS = "allowed@example.com, Other@Example.com";
    process.env.MAX_USERS = "5";

    const effective = policy.getEffectiveSignupPolicy();
    expect(effective).toMatchObject({
      mode: "allowlist",
      maxUsers: 5,
      allowedEmails: ["allowed@example.com", "other@example.com"],
      source: "env",
      overridden: { mode: false, maxUsers: false, allowedEmails: false },
    });
    expect(users.resolveNewAccountPolicy("allowed@example.com")).toEqual({
      ok: true,
      email: "allowed@example.com",
      isOwner: false,
    });
    expect(users.resolveNewAccountPolicy("stranger@example.com")).toEqual({
      ok: false,
      reason: "not_allowed",
    });
  });

  it("opens sign-up when SIGNUP_MODE=open and ignores invalid MAX_USERS", () => {
    process.env.SIGNUP_MODE = "open";
    process.env.MAX_USERS = "many";
    expect(policy.getEffectiveSignupPolicy()).toMatchObject({
      mode: "open",
      maxUsers: null,
      source: "env",
    });
    expect(users.resolveNewAccountPolicy("anyone@example.com")).toEqual({
      ok: true,
      email: "anyone@example.com",
      isOwner: false,
    });
  });

  it("enforces MAX_USERS from the environment", () => {
    process.env.SIGNUP_MODE = "open";
    process.env.MAX_USERS = "1";
    expect(users.createUserAccount({ email: "first@example.com" }).ok).toBe(true);
    expect(users.resolveNewAccountPolicy("second@example.com")).toEqual({
      ok: false,
      reason: "max_users",
    });
  });
});

describe("database-backed signup policy override", () => {
  it("overrides env mode while keeping unset fields on env defaults", () => {
    process.env.SIGNUP_MODE = "allowlist";
    process.env.ALLOWED_EMAILS = "env@example.com";
    process.env.MAX_USERS = "1";

    const saved = policy.saveSignupPolicy({ mode: "open", maxUsers: 3 });
    expect(saved.ok).toBe(true);
    const effective = policy.getEffectiveSignupPolicy();
    expect(effective).toMatchObject({
      mode: "open",
      maxUsers: 3,
      allowedEmails: ["env@example.com"],
      source: "admin",
      overridden: { mode: true, maxUsers: true, allowedEmails: false },
    });
    expect(users.resolveNewAccountPolicy("anyone@example.com")).toEqual({
      ok: true,
      email: "anyone@example.com",
      isOwner: false,
    });
  });

  it("lets an admin override allowlist mode over env open mode and invite emails", () => {
    process.env.SIGNUP_MODE = "open";
    policy.saveSignupPolicy({ mode: "allowlist", maxUsers: null });
    expect(users.resolveNewAccountPolicy("stranger@example.com")).toEqual({
      ok: false,
      reason: "not_allowed",
    });

    const invited = policy.addAllowlistEmail("Friend@Example.com");
    expect(invited).toMatchObject({ ok: true, changed: true });
    expect(policy.getEffectiveSignupPolicy().allowedEmails).toEqual(["friend@example.com"]);
    expect(users.resolveNewAccountPolicy("friend@example.com")).toEqual({
      ok: true,
      email: "friend@example.com",
      isOwner: false,
    });
    expect(users.resolveNewAccountPolicy("stranger@example.com")).toEqual({
      ok: false,
      reason: "not_allowed",
    });
  });

  it("null maxUsers removes an env cap and a number cap overrides a larger env value", () => {
    process.env.SIGNUP_MODE = "open";
    process.env.MAX_USERS = "1";
    expect(users.createUserAccount({ email: "first@example.com" }).ok).toBe(true);
    expect(users.resolveNewAccountPolicy("second@example.com")).toEqual({
      ok: false,
      reason: "max_users",
    });

    policy.saveSignupPolicy({ mode: "open", maxUsers: null });
    expect(users.resolveNewAccountPolicy("second@example.com")).toEqual({
      ok: true,
      email: "second@example.com",
      isOwner: false,
    });

    process.env.MAX_USERS = "10";
    policy.saveSignupPolicy({ mode: "open", maxUsers: 1 });
    expect(users.resolveNewAccountPolicy("third@example.com")).toEqual({
      ok: false,
      reason: "max_users",
    });
  });

  it("removing an env allowlisted email writes an override that blocks it", () => {
    process.env.SIGNUP_MODE = "allowlist";
    process.env.ALLOWED_EMAILS = "env@example.com, keep@example.com";
    const removed = policy.removeAllowlistEmail("env@example.com");
    expect(removed).toMatchObject({ ok: true, changed: true });
    expect(policy.getEffectiveSignupPolicy()).toMatchObject({
      allowedEmails: ["keep@example.com"],
      overridden: { mode: false, maxUsers: false, allowedEmails: true },
    });
    expect(users.resolveNewAccountPolicy("env@example.com")).toEqual({
      ok: false,
      reason: "not_allowed",
    });
    expect(users.resolveNewAccountPolicy("keep@example.com").ok).toBe(true);

    const removedLast = policy.removeAllowlistEmail("keep@example.com");
    expect(removedLast).toMatchObject({ ok: true, changed: true });
    expect(policy.getEffectiveSignupPolicy().allowedEmails).toEqual([]);
    expect(users.resolveNewAccountPolicy("keep@example.com")).toEqual({
      ok: false,
      reason: "not_allowed",
    });
  });

  it("dedupes invites, validates emails and preserves mode/max settings", () => {
    policy.saveSignupPolicy({ mode: "allowlist", maxUsers: 2 });
    expect(policy.addAllowlistEmail("not-an-email")).toMatchObject({ ok: false });
    const first = policy.addAllowlistEmail("New@Example.com");
    expect(first).toMatchObject({ ok: true, changed: true });
    const again = policy.addAllowlistEmail("new@example.com");
    expect(again).toMatchObject({ ok: true, changed: false });
    expect(policy.getEffectiveSignupPolicy()).toMatchObject({
      mode: "allowlist",
      maxUsers: 2,
      allowedEmails: ["new@example.com"],
    });
  });

  it("end-to-end upsert uses override allowlist and max users", () => {
    process.env.SIGNUP_MODE = "open";
    policy.saveSignupPolicy({ mode: "allowlist", maxUsers: 2 });
    policy.addAllowlistEmail("friend@example.com");
    const allowed = users.upsertUserOnSignIn({ email: "friend@example.com" });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.created).toBe(true);

    const refused = users.upsertUserOnSignIn({ email: "stranger@example.com" });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toBe("not_allowed");

    policy.addAllowlistEmail("second@example.com");
    policy.addAllowlistEmail("third@example.com");
    expect(users.upsertUserOnSignIn({ email: "second@example.com" }).ok).toBe(true);
    const overCap = users.upsertUserOnSignIn({ email: "third@example.com" });
    expect(overCap.ok).toBe(false);
    if (!overCap.ok) expect(overCap.reason).toBe("max_users");
  });

  it("resets to environment defaults and reports view metadata", () => {
    process.env.SIGNUP_MODE = "allowlist";
    process.env.ALLOWED_EMAILS = "env@example.com";
    process.env.MAX_USERS = "4";
    const before = policy.getSignupPolicyView();
    expect(before).toMatchObject({
      source: "env",
      overridePresent: false,
      mode: "allowlist",
      maxUsers: 4,
      allowedEmails: ["env@example.com"],
    });
    expect(before.envDefaults).toEqual({
      mode: "allowlist",
      maxUsers: 4,
      allowedEmails: ["env@example.com"],
    });

    policy.saveSignupPolicy({ mode: "open", maxUsers: 7 });
    process.env.SIGNUP_MODE = "allowlist";
    const during = policy.getSignupPolicyView();
    expect(during).toMatchObject({
      source: "admin",
      overridePresent: true,
      mode: "open",
      maxUsers: 7,
      overridden: { mode: true, maxUsers: true, allowedEmails: false },
    });

    const after = policy.resetSignupPolicy();
    expect(after).toMatchObject({ source: "env", mode: "allowlist", maxUsers: 4 });
    expect(policy.readSignupPolicyOverride()).toBeNull();
  });
});
