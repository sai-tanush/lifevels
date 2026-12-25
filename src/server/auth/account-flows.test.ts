import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-auth-flows-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.EMAIL_PROVIDER = "log";
process.env.DEV_MAIL_DIR = path.join(tmpDir, "dev-mail");
delete process.env.MSG91_AUTH_KEY;

type FlowsModule = typeof import("./account-flows");
type UsersModule = typeof import("@/server/system/users");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type CredentialsModule = typeof import("@/server/system/credentials");
type TokensModule = typeof import("@/server/system/auth-tokens");

let flows: FlowsModule;
let users: UsersModule;
let schema: SchemaModule;
let client: ClientModule;
let credentials: CredentialsModule;
let tokens: TokensModule;

const APP_URL = "http://localhost:3000";
const GOOD_PASSWORD = "correct-horse-battery";

function resetSignupEnv() {
  process.env.SIGNUP_MODE = "open";
  process.env.ALLOWED_EMAILS = "";
  delete process.env.OWNER_EMAIL;
  delete process.env.MAX_USERS;
}

function clearAuthData() {
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.users).run();
}

function outboxRows(to?: string, template?: string) {
  return client.systemDb
    .select()
    .from(schema.emailOutbox)
    .all()
    .filter((row) => (!to || row.toEmail === to) && (!template || row.template === template));
}

function variablesOf(row: { variablesJson: string }): Record<string, string | number> {
  return JSON.parse(row.variablesJson) as Record<string, string | number>;
}

function tokenFromUrl(url: string): string {
  return new URL(url).searchParams.get("token") ?? "";
}

async function signUp(email = "alice@example.com", password = GOOD_PASSWORD) {
  return flows.signUpWithPassword({
    name: "Alice",
    email,
    password,
    appUrl: APP_URL,
  });
}

async function verifyUserFromOutbox(email = "alice@example.com") {
  const mail = outboxRows(email, "verify_email").at(-1);
  expect(mail).toBeTruthy();
  const token = tokenFromUrl(String(variablesOf(mail!).verifyUrl));
  const verified = await flows.verifyEmailWithToken({ token, appUrl: APP_URL });
  expect(verified).toEqual({ ok: true });
  return token;
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  flows = await import("./account-flows");
  users = await import("@/server/system/users");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  credentials = await import("@/server/system/credentials");
  tokens = await import("@/server/system/auth-tokens");
});

beforeEach(() => {
  resetSignupEnv();
  clearAuthData();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("sign-up policy", () => {
  it(
    "creates an unverified user, credential and verify email without creating the user DB file",
    async () => {
      const result = await flows.signUpWithPassword({
        name: "Alice",
        email: "Alice@Example.com",
        password: GOOD_PASSWORD,
        appUrl: APP_URL,
      });
      expect(result).toEqual({ ok: true });

      const user = users.findUserByEmail("alice@example.com");
      expect(user).toBeTruthy();
      expect(user?.emailVerifiedAt).toBeNull();
      expect(user?.lastLoginAt).toBeNull();
      expect(user?.sessionVersion).toBe(0);
      expect(fs.existsSync(user!.dbPath)).toBe(false);
      expect(credentials.hasPasswordCredential(user!.id)).toBe(true);

      const mails = outboxRows("alice@example.com", "verify_email");
      expect(mails).toHaveLength(1);
      const vars = variablesOf(mails[0]);
      expect(vars.name).toBe("Alice");
      expect(vars.expiresInHours).toBe(24);
      expect(vars.appUrl).toBe(APP_URL);
      const verifyUrl = new URL(String(vars.verifyUrl));
      expect(verifyUrl.pathname).toBe("/verify-email");
      const token = verifyUrl.searchParams.get("token") ?? "";
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(mails[0].variablesJson).not.toBe("{}");

      const storedTokens = client.systemDb.select().from(schema.authTokens).all();
      expect(storedTokens).toHaveLength(1);
      expect(storedTokens[0].tokenHash).toBe(tokens.hashAuthToken(token));
      expect(storedTokens[0].tokenHash).not.toBe(token);
    },
    30000,
  );

  it("applies allowlist, open, MAX_USERS and owner rules with the same neutral result", async () => {
    process.env.SIGNUP_MODE = "allowlist";
    process.env.ALLOWED_EMAILS = "allowed@example.com";
    process.env.OWNER_EMAIL = "owner@example.com";
    const allowed = await signUp("allowed@example.com");
    const refused = await signUp("stranger@example.com");
    expect(allowed).toEqual({ ok: true });
    expect(refused).toEqual(allowed);
    expect(users.findUserByEmail("allowed@example.com")).toBeTruthy();
    expect(users.findUserByEmail("stranger@example.com")).toBeNull();
    expect(outboxRows("stranger@example.com")).toHaveLength(0);

    clearAuthData();
    resetSignupEnv();
    process.env.MAX_USERS = "1";
    expect(await signUp("one@example.com")).toEqual({ ok: true });
    expect(await signUp("two@example.com")).toEqual({ ok: true });
    expect(users.findUserByEmail("one@example.com")).toBeTruthy();
    expect(users.findUserByEmail("two@example.com")).toBeNull();
    expect(outboxRows("two@example.com")).toHaveLength(0);

    clearAuthData();
    resetSignupEnv();
    process.env.SIGNUP_MODE = "allowlist";
    process.env.OWNER_EMAIL = "owner@example.com";
    expect(await signUp("owner@example.com")).toEqual({ ok: true });
    expect(users.findUserByEmail("owner@example.com")).toBeNull();
    expect(outboxRows("owner@example.com")).toHaveLength(0);
  }, 40000);

  it(
    "never creates the owner account by email sign-up; a later owner sign-in ignores an attacker password",
    async () => {
      process.env.SIGNUP_MODE = "allowlist";
      process.env.OWNER_EMAIL = "owner@example.com";
      const attackerPassword = "attacker-long-password";
      expect(
        await flows.signUpWithPassword({
          name: "Attacker",
          email: "owner@example.com",
          password: attackerPassword,
          appUrl: APP_URL,
        }),
      ).toEqual({ ok: true });

      expect(users.findUserByEmail("owner@example.com")).toBeNull();
      expect(outboxRows("owner@example.com")).toHaveLength(0);
      expect(client.systemDb.select().from(schema.userCredentials).all()).toHaveLength(0);
      expect(client.systemDb.select().from(schema.authTokens).all()).toHaveLength(0);

      // What the APP_PASSWORD sign-in calls: it creates a verified owner row.
      const owner = users.ensureOwner();
      expect(owner.email).toBe("owner@example.com");
      expect(owner.role).toBe("owner");
      expect(owner.emailVerifiedAt).toBeInstanceOf(Date);

      const attackerLogin = await flows.authenticateWithPassword({
        email: "owner@example.com",
        password: attackerPassword,
      });
      expect(attackerLogin).toEqual({
        ok: false,
        error: "Email or password is wrong.",
        reason: "wrong_password",
      });
      expect(credentials.hasPasswordCredential(owner.id)).toBe(false);
    },
    40000,
  );

  it("does not enumerate accounts on sign-up", async () => {
    expect(await signUp("existing@example.com")).toEqual({ ok: true });
    await verifyUserFromOutbox("existing@example.com");
    // A second sign-up with the same address (even a different password) looks
    // identical but changes nothing and sends no mail.
    const before = outboxRows("existing@example.com");
    const again = await flows.signUpWithPassword({
      name: "Someone Else",
      email: "existing@example.com",
      password: "another-long-password",
      appUrl: APP_URL,
    });
    expect(again).toEqual({ ok: true });
    expect(outboxRows("existing@example.com")).toHaveLength(before.length);
    expect(users.findUserByEmail("existing@example.com")?.name).toBe("Alice");

    const verified = await flows.authenticateWithPassword({
      email: "existing@example.com",
      password: GOOD_PASSWORD,
    });
    expect(verified.ok).toBe(true);
    const withNew = await flows.authenticateWithPassword({
      email: "existing@example.com",
      password: "another-long-password",
    });
    expect(withNew).toEqual({
      ok: false,
      error: "Email or password is wrong.",
      reason: "wrong_password",
    });
  }, 40000);

  it("validates password policy before creating an account", async () => {
    const weak = await signUp("weak@example.com", "short");
    expect(weak.ok).toBe(false);
    expect(users.findUserByEmail("weak@example.com")).toBeNull();
    expect(outboxRows("weak@example.com")).toHaveLength(0);

    const sameAsEmail = await signUp("same@example.com", "same@example.com");
    expect(sameAsEmail).toEqual({ ok: false, error: "Don't use your email address as your password." });
  }, 20000);
});

describe("email verification and unverified login", () => {
  it(
    "refuses login until verified, then verifies once and queues welcome",
    async () => {
      await signUp("bob@example.com");
      const blocked = await flows.authenticateWithPassword({
        email: "bob@example.com",
        password: GOOD_PASSWORD,
      });
      expect(blocked).toEqual({
        ok: false,
        error: "Confirm your email first.",
        unverified: true,
        reason: "unverified",
      });
      const wrong = await flows.authenticateWithPassword({
        email: "bob@example.com",
        password: "wrong-long-password",
      });
      expect(wrong).toEqual({
        ok: false,
        error: "Email or password is wrong.",
        reason: "wrong_password",
      });

      const token = await verifyUserFromOutbox("bob@example.com");
      expect(users.findUserByEmail("bob@example.com")?.emailVerifiedAt).toBeInstanceOf(Date);
      expect(outboxRows("bob@example.com", "welcome")).toHaveLength(1);

      const now = await flows.authenticateWithPassword({
        email: "bob@example.com",
        password: GOOD_PASSWORD,
      });
      expect(now.ok).toBe(true);

      const reused = await flows.verifyEmailWithToken({ token, appUrl: APP_URL });
      expect(reused).toEqual({
        ok: false,
        error: "That link is invalid or has expired. Request a new one.",
      });
      expect(outboxRows("bob@example.com", "welcome")).toHaveLength(1);
    },
    40000,
  );

  it(
    "resends neutrally and replaces the older verification token",
    async () => {
      await signUp("carol@example.com");
      const first = outboxRows("carol@example.com", "verify_email")[0];
      const firstName = variablesOf(first).name;
      expect(firstName).toBe("Alice");
      const firstToken = tokenFromUrl(String(variablesOf(first).verifyUrl));

      const resend = await flows.resendVerification({
        email: "carol@example.com",
        appUrl: APP_URL,
      });
      expect(resend).toEqual({ ok: true });
      const mails = outboxRows("carol@example.com", "verify_email");
      expect(mails).toHaveLength(2);
      const secondToken = tokenFromUrl(String(variablesOf(mails[1]).verifyUrl));
      expect(secondToken).not.toBe(firstToken);

      expect(
        await flows.verifyEmailWithToken({ token: firstToken, appUrl: APP_URL }),
      ).toEqual({
        ok: false,
        error: "That link is invalid or has expired. Request a new one.",
      });
      expect(
        await flows.verifyEmailWithToken({ token: secondToken, appUrl: APP_URL }),
      ).toEqual({ ok: true });

      const before = outboxRows("carol@example.com", "verify_email").length;
      expect(
        await flows.resendVerification({ email: "carol@example.com", appUrl: APP_URL }),
      ).toEqual({ ok: true });
      expect(outboxRows("carol@example.com", "verify_email")).toHaveLength(before);
      expect(await flows.resendVerification({ email: "nobody@example.com", appUrl: APP_URL })).toEqual(
        { ok: true },
      );
      expect(outboxRows("nobody@example.com")).toHaveLength(0);
    },
    40000,
  );
});

describe("password reset", () => {
  it(
    "creates a credential for a verified Google-only user, bumps sessions and invalidates tokens",
    async () => {
      process.env.SIGNUP_MODE = "allowlist";
      process.env.ALLOWED_EMAILS = "google@example.com";
      const google = users.upsertUserOnSignIn({ email: "google@example.com", name: "G" });
      expect(google.ok).toBe(true);
      if (!google.ok) return;
      expect(google.user.emailVerifiedAt).toBeInstanceOf(Date);
      expect(credentials.hasPasswordCredential(google.user.id)).toBe(false);

      expect(
        await flows.requestPasswordReset({ email: "google@example.com", appUrl: APP_URL }),
      ).toEqual({ ok: true });
      const resetMail = outboxRows("google@example.com", "password_reset");
      expect(resetMail).toHaveLength(1);
      const vars = variablesOf(resetMail[0]);
      expect(vars.expiresInMinutes).toBe(60);
      const resetToken = tokenFromUrl(String(vars.resetUrl));
      const pendingVerify = tokens.issueAuthToken({
        userId: google.user.id,
        type: "verify_email",
      });

      const mismatch = await flows.resetPasswordWithToken({
        token: resetToken,
        password: GOOD_PASSWORD,
        confirmPassword: "something-else-long",
        appUrl: APP_URL,
      });
      expect(mismatch).toEqual({ ok: false, error: "Passwords don't match." });
      const weak = await flows.resetPasswordWithToken({
        token: resetToken,
        password: "short",
        confirmPassword: "short",
        appUrl: APP_URL,
      });
      expect(weak.ok).toBe(false);

      const reset = await flows.resetPasswordWithToken({
        token: resetToken,
        password: GOOD_PASSWORD,
        confirmPassword: GOOD_PASSWORD,
        appUrl: APP_URL,
      });
      expect(reset).toEqual({ ok: true, userId: google.user.id });
      expect(credentials.hasPasswordCredential(google.user.id)).toBe(true);
      expect(users.findUserById(google.user.id)?.sessionVersion).toBe(1);
      expect(users.findUserById(google.user.id)?.emailVerifiedAt).toBeInstanceOf(Date);
      expect(tokens.peekAuthToken(pendingVerify.token, "verify_email")).toEqual({
        ok: false,
        reason: "used",
      });
      expect(outboxRows("google@example.com", "password_changed")).toHaveLength(1);

      const again = await flows.resetPasswordWithToken({
        token: resetToken,
        password: "another-long-password",
        confirmPassword: "another-long-password",
        appUrl: APP_URL,
      });
      expect(again).toEqual({
        ok: false,
        error: "That link is invalid or has expired. Request a new one.",
      });

      const login = await flows.authenticateWithPassword({
        email: "google@example.com",
        password: GOOD_PASSWORD,
      });
      expect(login.ok).toBe(true);
    },
    50000,
  );

  it(
    "only emails active verified users and never reveals whether an account exists",
    async () => {
      await signUp("unverified@example.com");
      const unverified = await flows.requestPasswordReset({
        email: "unverified@example.com",
        appUrl: APP_URL,
      });
      expect(unverified).toEqual({ ok: true });
      expect(outboxRows("unverified@example.com", "password_reset")).toHaveLength(0);

      const unknown = await flows.requestPasswordReset({
        email: "unknown@example.com",
        appUrl: APP_URL,
      });
      expect(unknown).toEqual(unverified);
      expect(outboxRows("unknown@example.com")).toHaveLength(0);

      await verifyUserFromOutbox("unverified@example.com");
      const verified = await flows.requestPasswordReset({
        email: "unverified@example.com",
        appUrl: APP_URL,
      });
      expect(verified).toEqual({ ok: true });
      expect(outboxRows("unverified@example.com", "password_reset")).toHaveLength(1);

      const user = users.findUserByEmail("unverified@example.com")!;
      client.systemDb
        .update(schema.users)
        .set({ status: "disabled" })
        .where(eq(schema.users.id, user.id))
        .run();
      const before = outboxRows("unverified@example.com", "password_reset").length;
      expect(
        await flows.requestPasswordReset({ email: "unverified@example.com", appUrl: APP_URL }),
      ).toEqual({ ok: true });
      expect(outboxRows("unverified@example.com", "password_reset")).toHaveLength(before);
    },
    50000,
  );
});

describe("pre-hijack defence and Google sign-in", () => {
  it(
    "Google sign-in marks an unverified password sign-up verified and deletes its password",
    async () => {
      await signUp("victim@example.com");
      const before = users.findUserByEmail("victim@example.com")!;
      expect(before.emailVerifiedAt).toBeNull();
      expect(credentials.hasPasswordCredential(before.id)).toBe(true);
      const pendingToken = outboxRows("victim@example.com", "verify_email")[0];

      // The real mailbox owner signs in with Google.
      const google = users.upsertUserOnSignIn({
        email: "victim@example.com",
        name: "Real Owner",
        image: "https://example.com/avatar.png",
      });
      expect(google.ok).toBe(true);
      if (!google.ok) return;
      expect(google.created).toBe(false);
      expect(google.user.emailVerifiedAt).toBeInstanceOf(Date);
      expect(google.user.name).toBe("Real Owner");
      expect(credentials.hasPasswordCredential(before.id)).toBe(false);

      const passwordLogin = await flows.authenticateWithPassword({
        email: "victim@example.com",
        password: GOOD_PASSWORD,
      });
      expect(passwordLogin).toEqual({
        ok: false,
        error: "Email or password is wrong.",
        reason: "wrong_password",
      });

      const token = tokenFromUrl(String(variablesOf(pendingToken).verifyUrl));
      expect(await flows.verifyEmailWithToken({ token, appUrl: APP_URL })).toEqual({
        ok: false,
        error: "That link is invalid or has expired. Request a new one.",
      });
    },
    40000,
  );

  it(
    "keeps the password when Google signs in to an already-verified account",
    async () => {
      await signUp("both@example.com");
      await verifyUserFromOutbox("both@example.com");
      const user = users.findUserByEmail("both@example.com")!;
      const google = users.upsertUserOnSignIn({ email: "both@example.com", name: "Both" });
      expect(google.ok).toBe(true);
      expect(credentials.hasPasswordCredential(user.id)).toBe(true);
      expect(
        await flows.authenticateWithPassword({ email: "both@example.com", password: GOOD_PASSWORD }),
      ).toEqual({ ok: true, user: expect.objectContaining({ id: user.id }) });
    },
    40000,
  );
});

describe("password changes in Settings", () => {
  it(
    "changes or sets a password, bumps the session version and queues one email",
    async () => {
      process.env.SIGNUP_MODE = "open";
      const google = users.upsertUserOnSignIn({ email: "setter@example.com" });
      expect(google.ok).toBe(true);
      if (!google.ok) return;

      const set = await flows.setPasswordWithoutCurrent({
        userId: google.user.id,
        newPassword: GOOD_PASSWORD,
        confirmPassword: GOOD_PASSWORD,
        appUrl: APP_URL,
      });
      expect(set).toEqual({ ok: true, sessionVersion: 1 });
      expect(credentials.hasPasswordCredential(google.user.id)).toBe(true);
      expect(outboxRows("setter@example.com", "password_changed")).toHaveLength(1);

      const already = await flows.setPasswordWithoutCurrent({
        userId: google.user.id,
        newPassword: "another-long-password",
        confirmPassword: "another-long-password",
        appUrl: APP_URL,
      });
      expect(already.ok).toBe(false);

      const wrongCurrent = await flows.changePasswordWithCurrent({
        userId: google.user.id,
        currentPassword: "not-the-current-password",
        newPassword: "another-long-password",
        confirmPassword: "another-long-password",
        appUrl: APP_URL,
      });
      expect(wrongCurrent).toEqual({ ok: false, error: "Current password is wrong." });

      const changed = await flows.changePasswordWithCurrent({
        userId: google.user.id,
        currentPassword: GOOD_PASSWORD,
        newPassword: "another-long-password",
        confirmPassword: "another-long-password",
        appUrl: APP_URL,
      });
      expect(changed).toEqual({ ok: true, sessionVersion: 2 });
      expect(outboxRows("setter@example.com", "password_changed")).toHaveLength(2);
      expect(
        await flows.authenticateWithPassword({
          email: "setter@example.com",
          password: "another-long-password",
        }),
      ).toMatchObject({ ok: true });
    },
    50000,
  );
});

describe("disabled account sign-in", () => {
  it(
    "shows the disabled message only with the right password and keeps wrong passwords generic",
    async () => {
      await signUp("disabled@example.com");
      await verifyUserFromOutbox("disabled@example.com");
      const user = users.findUserByEmail("disabled@example.com")!;
      client.systemDb
        .update(schema.users)
        .set({ status: "disabled" })
        .where(eq(schema.users.id, user.id))
        .run();

      expect(
        await flows.authenticateWithPassword({
          email: "disabled@example.com",
          password: GOOD_PASSWORD,
        }),
      ).toEqual({
        ok: false,
        error: "This account is disabled. Contact the person who runs this Lifevels.",
        reason: "disabled",
      });

      expect(
        await flows.authenticateWithPassword({
          email: "disabled@example.com",
          password: "wrong-long-password",
        }),
      ).toEqual({
        ok: false,
        error: "Email or password is wrong.",
        reason: "disabled",
      });
    },
    40000,
  );
});

describe("delete account confirmation", () => {
  it(
    "requires the current password for password accounts and rate limits wrong passwords",
    async () => {
      await signUp("delete-password@example.com");
      const user = users.findUserByEmail("delete-password@example.com")!;
      const input = {
        userId: user.id,
        email: user.email,
        typedEmail: user.email,
      };

      expect(
        await flows.verifyDeleteAccountConfirmation({
          ...input,
          password: GOOD_PASSWORD,
        }),
      ).toEqual({ ok: true });
      expect(
        await flows.verifyDeleteAccountConfirmation({
          ...input,
          typedEmail: "other@example.com",
          password: GOOD_PASSWORD,
        }),
      ).toEqual({ ok: false, error: "That email doesn't match your account." });
      expect(
        await flows.verifyDeleteAccountConfirmation({
          ...input,
          password: "wrong-long-password",
        }),
      ).toEqual({ ok: false, error: "Current password is wrong." });
      expect(
        await flows.verifyDeleteAccountConfirmation({
          ...input,
          password: "",
        }),
      ).toEqual({ ok: false, error: "Current password is wrong." });

      client.systemDb.delete(schema.authAttempts).run();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          await flows.verifyDeleteAccountConfirmation({
            ...input,
            password: "wrong-long-password",
          }),
        ).toEqual({ ok: false, error: "Current password is wrong." });
      }
      expect(
        await flows.verifyDeleteAccountConfirmation({
          ...input,
          password: GOOD_PASSWORD,
        }),
      ).toEqual({
        ok: false,
        error: "Too many tries. Wait a few minutes and try again.",
      });
    },
    40000,
  );

  it(
    "does not spend the rate limit budget on a correct password",
    async () => {
      await signUp("delete-release@example.com");
      const user = users.findUserByEmail("delete-release@example.com")!;
      const input = {
        userId: user.id,
        email: user.email,
        typedEmail: user.email,
      };

      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect(
          await flows.verifyDeleteAccountConfirmation({
            ...input,
            password: "wrong-long-password",
          }),
        ).toEqual({ ok: false, error: "Current password is wrong." });
      }
      for (let attempt = 0; attempt < 2; attempt += 1) {
        expect(
          await flows.verifyDeleteAccountConfirmation({
            ...input,
            password: GOOD_PASSWORD,
          }),
        ).toEqual({ ok: true });
      }
    },
    40000,
  );

  it("treats a Google account with a password credential as password protected", async () => {
    const google = users.upsertUserOnSignIn({ email: "delete-both@example.com" });
    expect(google.ok).toBe(true);
    if (!google.ok) return;
    await credentials.setPasswordCredential(google.user.id, GOOD_PASSWORD);
    const input = {
      userId: google.user.id,
      email: google.user.email,
      typedEmail: google.user.email,
      typedDelete: "DELETE",
    };

    expect(await flows.verifyDeleteAccountConfirmation(input)).toEqual({
      ok: false,
      error: "Current password is wrong.",
    });
    expect(
      await flows.verifyDeleteAccountConfirmation({ ...input, password: GOOD_PASSWORD }),
    ).toEqual({ ok: true });
  });

  it("requires the typed word DELETE and email for accounts without a password", async () => {
    const google = users.upsertUserOnSignIn({ email: "delete-google@example.com" });
    expect(google.ok).toBe(true);
    if (!google.ok) return;
    expect(credentialHasPassword(google.user.id)).toBe(false);
    const input = {
      userId: google.user.id,
      email: google.user.email,
      typedEmail: google.user.email,
    };

    expect(await flows.verifyDeleteAccountConfirmation(input)).toEqual({
      ok: false,
      error: "Type DELETE to confirm.",
    });
    expect(
      await flows.verifyDeleteAccountConfirmation({ ...input, typedDelete: "delete" }),
    ).toEqual({ ok: true });
    expect(
      await flows.verifyDeleteAccountConfirmation({
        ...input,
        typedDelete: "DELETE",
        typedEmail: "other@example.com",
      }),
    ).toEqual({ ok: false, error: "That email doesn't match your account." });
  });
});

function credentialHasPassword(userId: string): boolean {
  return credentials.hasPasswordCredential(userId);
}
