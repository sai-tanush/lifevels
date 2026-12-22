import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-users-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type UsersModule = typeof import("./users");
type SchemaModule = typeof import("./schema");
type ClientModule = typeof import("./client");
type CredentialsModule = typeof import("./credentials");
type TokensModule = typeof import("./auth-tokens");
type UserCacheModule = typeof import("./user-cache");

let usersMod: UsersModule;
let schema: SchemaModule;
let client: ClientModule;
let credentialsMod: CredentialsModule;
let tokensMod: TokensModule;
let cacheMod: UserCacheModule;
let runSystemMigrations: typeof import("./migrate").runSystemMigrations;

function resetSignupEnv() {
  delete process.env.SIGNUP_MODE;
  delete process.env.OWNER_EMAIL;
  delete process.env.MAX_USERS;
  process.env.ALLOWED_EMAILS = "";
}

beforeAll(async () => {
  resetSignupEnv();
  runSystemMigrations = (await import("./migrate")).runSystemMigrations;
  runSystemMigrations();
  usersMod = await import("./users");
  schema = await import("./schema");
  client = await import("./client");
  credentialsMod = await import("./credentials");
  tokensMod = await import("./auth-tokens");
  cacheMod = await import("./user-cache");
});

beforeEach(() => {
  resetSignupEnv();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("upsertUserOnSignIn", () => {
  it("allows only allowlisted emails in the default allowlist mode", () => {
    process.env.ALLOWED_EMAILS = "owner@example.com, friend@example.com";

    const refused = usersMod.upsertUserOnSignIn({ email: "stranger@example.com" });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toBe("not_allowed");

    const allowed = usersMod.upsertUserOnSignIn({ email: "Friend@Example.com", name: "Friend" });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.created).toBe(true);
      expect(allowed.user.email).toBe("friend@example.com");
      expect(allowed.user.role).toBe("member");
      expect(allowed.user.dbPath).toBe(path.join(tmpDir, "planner-users", `${allowed.user.id}.db`));
    }
  });

  it("refuses everyone in allowlist mode when ALLOWED_EMAILS is empty", () => {
    const result = usersMod.upsertUserOnSignIn({ email: "anyone@example.com" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_allowed");
  });

  it("lets any email sign up in open mode", () => {
    process.env.SIGNUP_MODE = "open";
    const result = usersMod.upsertUserOnSignIn({ email: "anyone@example.com" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.created).toBe(true);
      expect(result.user.role).toBe("member");
    }
  });

  it("enforces MAX_USERS for new sign-ups only", () => {
    process.env.SIGNUP_MODE = "open";
    process.env.MAX_USERS = "2";

    const first = usersMod.upsertUserOnSignIn({ email: "one@example.com" });
    const second = usersMod.upsertUserOnSignIn({ email: "two@example.com" });
    expect(first.ok && second.ok).toBe(true);

    const third = usersMod.upsertUserOnSignIn({ email: "three@example.com" });
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.reason).toBe("max_users");

    const returning = usersMod.upsertUserOnSignIn({ email: "one@example.com" });
    expect(returning.ok).toBe(true);
    if (returning.ok) expect(returning.created).toBe(false);
  });

  it("refuses disabled users even when they are allowlisted", () => {
    process.env.ALLOWED_EMAILS = "friend@example.com";
    const first = usersMod.upsertUserOnSignIn({ email: "friend@example.com" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    client.systemDb
      .update(schema.users)
      .set({ status: "disabled" })
      .where(eq(schema.users.id, first.user.id))
      .run();

    const again = usersMod.upsertUserOnSignIn({ email: "friend@example.com" });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.reason).toBe("disabled");
  });

  it("makes the owner own DATABASE_PATH and lets an existing row be adopted", () => {
    process.env.ALLOWED_EMAILS = "boss@example.com";
    const owner = usersMod.upsertUserOnSignIn({ email: "boss@example.com" });
    expect(owner.ok).toBe(true);
    if (owner.ok) {
      expect(owner.user.role).toBe("owner");
      expect(owner.user.dbPath).toBe(path.resolve(process.env.DATABASE_PATH!));
    }
    expect(usersMod.getOwner()?.email).toBe("boss@example.com");

    client.systemDb.delete(schema.users).run();
    process.env.ALLOWED_EMAILS = "boss@example.com, other@example.com";
    process.env.OWNER_EMAIL = "other@example.com";
    const member = usersMod.upsertUserOnSignIn({ email: "boss@example.com" });
    expect(member.ok).toBe(true);
    if (member.ok) expect(member.user.role).toBe("member");

    process.env.OWNER_EMAIL = "boss@example.com";
    const adopted = usersMod.upsertUserOnSignIn({ email: "boss@example.com" });
    expect(adopted.ok).toBe(true);
    if (adopted.ok) {
      expect(adopted.user.role).toBe("owner");
      expect(adopted.user.dbPath).toBe(path.resolve(process.env.DATABASE_PATH!));
    }
  });

  it("returns existing users even after they leave ALLOWED_EMAILS and updates their profile", () => {
    process.env.ALLOWED_EMAILS = "friend@example.com";
    const first = usersMod.upsertUserOnSignIn({
      email: "friend@example.com",
      name: "Old Name",
      image: "https://example.com/old.png",
    });
    expect(first.ok).toBe(true);

    process.env.ALLOWED_EMAILS = "";
    const returning = usersMod.upsertUserOnSignIn({
      email: "friend@example.com",
      name: "New Name",
      image: "https://example.com/new.png",
    });
    expect(returning.ok).toBe(true);
    if (returning.ok) {
      expect(returning.created).toBe(false);
      expect(returning.user.name).toBe("New Name");
      expect(returning.user.image).toBe("https://example.com/new.png");
      expect(returning.user.lastLoginAt).toBeInstanceOf(Date);
    }
    expect(usersMod.findUserByEmail("friend@example.com")).not.toBeNull();
    expect(usersMod.listActiveUsers()).toHaveLength(1);
  });
});

describe("owner and user management helpers", () => {
  it("creates the owner for password sign-in with owner@localhost when no email is configured", () => {
    const owner = usersMod.ensureOwner();
    expect(owner.email).toBe("owner@localhost");
    expect(owner.role).toBe("owner");
    expect(owner.dbPath).toBe(path.resolve(process.env.DATABASE_PATH!));
    expect(usersMod.ensureOwner().id).toBe(owner.id);
    expect(usersMod.getOwner()?.id).toBe(owner.id);
  });

  it(
    "ensureOwner removes credentials, tokens and sessions when verifying an unverified owner row",
    async () => {
      process.env.OWNER_EMAIL = "owner@example.com";
      process.env.SIGNUP_MODE = "allowlist";
      const created = usersMod.createUserAccount({
        email: "owner@example.com",
        name: "Owner",
        emailVerifiedAt: null,
        lastLoginAt: null,
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const id = created.user.id;
      await credentialsMod.setPasswordCredential(id, "attacker-long-password");
      const issued = tokensMod.issueAuthToken({ userId: id, type: "verify_email" });
      cacheMod.setCachedUser(id, created.user);

      const owner = usersMod.ensureOwner();
      expect(owner.id).toBe(id);
      expect(owner.role).toBe("owner");
      expect(owner.emailVerifiedAt).toBeInstanceOf(Date);
      expect(owner.sessionVersion).toBe(1);
      expect(credentialsMod.hasPasswordCredential(id)).toBe(false);
      expect(tokensMod.peekAuthToken(issued.token, "verify_email")).toEqual({
        ok: false,
        reason: "used",
      });
      expect(cacheMod.getCachedUser(id)).toEqual({ hit: false, user: null });
    },
    30000,
  );

  it(
    "ensureOwner cleans an unverified member row it adopts as owner",
    async () => {
      process.env.OWNER_EMAIL = "owner@example.com";
      process.env.SIGNUP_MODE = "allowlist";
      const id = "owner-adopt-unverified";
      const now = new Date();
      client.systemDb
        .insert(schema.users)
        .values({
          id,
          email: "owner@example.com",
          name: "Old Member",
          image: null,
          dbPath: path.join(process.env.USERS_DIR!, `${id}.db`),
          role: "member",
          status: "active",
          createdAt: now,
          lastLoginAt: null,
          emailVerifiedAt: null,
          sessionVersion: 0,
        })
        .run();
      await credentialsMod.setPasswordCredential(id, "attacker-long-password");
      const issued = tokensMod.issueAuthToken({ userId: id, type: "password_reset" });
      cacheMod.setCachedUser(id, usersMod.findUserById(id)!);

      const owner = usersMod.ensureOwner();
      expect(owner.id).toBe(id);
      expect(owner.role).toBe("owner");
      expect(owner.dbPath).toBe(path.resolve(process.env.DATABASE_PATH!));
      expect(owner.emailVerifiedAt).toBeInstanceOf(Date);
      expect(owner.sessionVersion).toBe(1);
      expect(credentialsMod.hasPasswordCredential(id)).toBe(false);
      expect(tokensMod.peekAuthToken(issued.token, "password_reset")).toEqual({
        ok: false,
        reason: "used",
      });
      expect(cacheMod.getCachedUser(id)).toEqual({ hit: false, user: null });
    },
    30000,
  );

  it("lists only active users and deletes a user row and database file", () => {
    process.env.SIGNUP_MODE = "open";
    const active = usersMod.upsertUserOnSignIn({ email: "active@example.com" });
    const disabled = usersMod.upsertUserOnSignIn({ email: "disabled@example.com" });
    expect(active.ok && disabled.ok).toBe(true);
    if (!active.ok || !disabled.ok) return;

    client.systemDb
      .update(schema.users)
      .set({ status: "disabled" })
      .where(eq(schema.users.id, disabled.user.id))
      .run();
    expect(usersMod.listActiveUsers().map((u) => u.email)).toEqual(["active@example.com"]);

    fs.mkdirSync(path.dirname(active.user.dbPath), { recursive: true });
    fs.writeFileSync(active.user.dbPath, "");
    expect(usersMod.deleteUser(active.user.id)).toBe(true);
    expect(usersMod.findUserById(active.user.id)).toBeNull();
    expect(fs.existsSync(active.user.dbPath)).toBe(false);
  });

  it("deletes a member along with the database and WAL/SHM files", () => {
    process.env.SIGNUP_MODE = "open";
    const created = usersMod.upsertUserOnSignIn({ email: "gone@example.com" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const { id, dbPath } = created.user;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.writeFileSync(`${dbPath}${suffix}`, "");
    }

    const result = usersMod.deleteUserAccount(id);
    expect(result.ok).toBe(true);
    expect(usersMod.findUserById(id)).toBeNull();
    for (const suffix of ["", "-wal", "-shm"]) {
      expect(fs.existsSync(`${dbPath}${suffix}`)).toBe(false);
    }
  });

  it("refuses to delete the owner while other users exist", () => {
    process.env.SIGNUP_MODE = "open";
    const owner = usersMod.ensureOwner();
    const member = usersMod.upsertUserOnSignIn({ email: "friend@example.com" });
    expect(member.ok).toBe(true);
    if (!member.ok) return;
    fs.mkdirSync(path.dirname(owner.dbPath), { recursive: true });
    fs.writeFileSync(owner.dbPath, "");

    const refused = usersMod.deleteUserAccount(owner.id);
    expect(refused).toEqual({ ok: false, reason: "owner_has_other_users" });
    expect(usersMod.findUserById(owner.id)).not.toBeNull();
    expect(fs.existsSync(owner.dbPath)).toBe(true);

    expect(usersMod.deleteUserAccount(member.user.id).ok).toBe(true);
    expect(usersMod.deleteUserAccount("missing-user")).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("updates last login time", () => {
    process.env.SIGNUP_MODE = "open";
    const created = usersMod.upsertUserOnSignIn({ email: "friend@example.com" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    client.systemDb
      .update(schema.users)
      .set({ lastLoginAt: null })
      .where(eq(schema.users.id, created.user.id))
      .run();
    usersMod.touchLastLogin(created.user.id);
    expect(usersMod.findUserById(created.user.id)?.lastLoginAt).toBeInstanceOf(Date);
  });
});
