import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-account-deletion-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.EMAIL_PROVIDER = "log";
process.env.DEV_MAIL_DIR = path.join(tmpDir, "dev-mail");
process.env.SIGNUP_MODE = "open";
delete process.env.MSG91_AUTH_KEY;

type UsersModule = typeof import("./users");
type SchemaModule = typeof import("./schema");
type ClientModule = typeof import("./client");
type ContextModule = typeof import("@/server/db/context");
type CredentialsModule = typeof import("./credentials");
type FlowsModule = typeof import("@/server/auth/account-flows");
type AccountDeletionModule = typeof import("./account-deletion");

let users: UsersModule;
let schema: SchemaModule;
let client: ClientModule;
let context: ContextModule;
let credentials: CredentialsModule;
let flows: FlowsModule;
let deletion: AccountDeletionModule;

const PASSWORD = "correct-horse-battery";

function outboxRows(template?: string) {
  return client.systemDb
    .select()
    .from(schema.emailOutbox)
    .all()
    .filter((row) => !template || row.template === template);
}

function createVerifiedUser(email: string, name = "Test Person") {
  const created = users.createUserAccount({ email, name, emailVerifiedAt: new Date() });
  if (!created.ok) throw new Error(`failed to create ${email}: ${created.reason}`);
  return created.user;
}

function setStatus(userId: string, status: "active" | "disabled") {
  client.systemDb.update(schema.users).set({ status }).where(eq(schema.users.id, userId)).run();
}

function setScheduledAt(userId: string, scheduledAt: Date | null) {
  client.systemDb
    .update(schema.users)
    .set({ deletionScheduledAt: scheduledAt })
    .where(eq(schema.users.id, userId))
    .run();
}

function rawScheduledAt(userId: string): number | null {
  const row = client.systemSqlite
    .prepare("select deletion_scheduled_at as value from users where id = ?")
    .get(userId) as { value: number | null } | undefined;
  return row?.value ?? null;
}

function insertUserRow(input: {
  id?: string;
  email: string;
  role?: "owner" | "member";
  status?: "active" | "disabled";
  deletionScheduledAt?: Date | null;
}) {
  const id = input.id ?? crypto.randomUUID();
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email: input.email,
      name: null,
      image: null,
      dbPath: path.join(tmpDir, "planner-users", `${id}.db`),
      role: input.role ?? "member",
      status: input.status ?? "active",
      createdAt: new Date(),
      lastLoginAt: null,
      emailVerifiedAt: new Date(),
      sessionVersion: 0,
      deletionScheduledAt: input.deletionScheduledAt ?? null,
    })
    .run();
  return id;
}

beforeAll(async () => {
  (await import("./migrate")).runSystemMigrations();
  users = await import("./users");
  schema = await import("./schema");
  client = await import("./client");
  context = await import("@/server/db/context");
  credentials = await import("./credentials");
  flows = await import("@/server/auth/account-flows");
  deletion = await import("./account-deletion");
});

beforeEach(() => {
  context.closeAllUserDbs();
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.users).run();
  fs.rmSync(path.join(tmpDir, "planner-users"), { recursive: true, force: true });
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("scheduleUserDeletion", () => {
  it("sets deletion 24 hours ahead, bumps the session version and enforces the owner rule", () => {
    const now = new Date("2026-12-20T10:00:00Z");
    const user = createVerifiedUser("schedule@example.com");
    const scheduled = users.scheduleUserDeletion(user.id, now);
    expect(scheduled.ok).toBe(true);
    if (!scheduled.ok) return;
    expect(scheduled.scheduledFor.toISOString()).toBe("2026-12-21T10:00:00.000Z");
    expect(scheduled.sessionVersion).toBe(1);
    const row = users.findUserById(user.id);
    expect(row?.deletionScheduledAt?.toISOString()).toBe("2026-12-21T10:00:00.000Z");
    expect(row?.sessionVersion).toBe(1);

    const owner = users.ensureOwner();
    expect(users.scheduleUserDeletion(owner.id, now)).toEqual({
      ok: false,
      reason: "owner_has_other_users",
    });
    expect(users.findUserById(owner.id)?.deletionScheduledAt).toBeNull();

    expect(users.scheduleUserDeletion("missing-user", now)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("allows the owner to schedule when they are the only account", () => {
    const owner = users.ensureOwner();
    const scheduled = users.scheduleUserDeletion(owner.id, new Date("2026-12-20T10:00:00Z"));
    expect(scheduled.ok).toBe(true);
    expect(users.findUserById(owner.id)?.deletionScheduledAt?.toISOString()).toBe(
      "2026-12-21T10:00:00.000Z",
    );
  });

  it("keeps the original deadline and session version when scheduled twice", () => {
    const now = new Date("2026-12-20T10:00:00Z");
    const user = createVerifiedUser("twice@example.com");
    const first = users.scheduleUserDeletion(user.id, now);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(rawScheduledAt(user.id)).toBe(now.getTime() + users.DELETION_COOLING_OFF_MS);

    const second = users.scheduleUserDeletion(user.id, new Date(now.getTime() + 60 * 60 * 1000));
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.alreadyScheduled).toBe(true);
    expect(second.scheduledFor.toISOString()).toBe(first.scheduledFor.toISOString());
    expect(second.sessionVersion).toBe(first.sessionVersion);
    expect(second.user.sessionVersion).toBe(1);
    expect(rawScheduledAt(user.id)).toBe(first.scheduledFor.getTime());
  });
});

describe("cancelling a scheduled deletion on sign-in", () => {
  it("password sign-in cancels only with the right password before the due time", async () => {
    const now = new Date();
    const user = createVerifiedUser("password@example.com");
    await credentials.setPasswordCredential(user.id, PASSWORD);
    expect(users.scheduleUserDeletion(user.id, now).ok).toBe(true);

    const wrong = await flows.authenticateWithPassword({
      email: user.email,
      password: "wrong-long-password",
      now,
    });
    expect(wrong.ok).toBe(false);
    expect(users.findUserById(user.id)?.deletionScheduledAt).not.toBeNull();

    const login = await flows.authenticateWithPassword({
      email: user.email,
      password: PASSWORD,
      now: new Date(now.getTime() + 1000),
    });
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    expect(login.deletionCancelled).toBe(true);
    expect(login.user.deletionScheduledAt).toBeNull();
    expect(users.findUserById(user.id)?.deletionScheduledAt).toBeNull();
  });

  it("password sign-in does not cancel when due or when the account is disabled", async () => {
    const now = new Date();
    const dueUser = createVerifiedUser("due@example.com");
    await credentials.setPasswordCredential(dueUser.id, PASSWORD);
    expect(
      users.scheduleUserDeletion(dueUser.id, new Date(now.getTime() - 25 * 60 * 60 * 1000)).ok,
    ).toBe(true);
    const dueLogin = await flows.authenticateWithPassword({
      email: dueUser.email,
      password: PASSWORD,
      now,
    });
    expect(dueLogin).toEqual({
      ok: false,
      error: AUTH_MESSAGES.accountDeletionDue,
      reason: "deletion_due",
    });
    expect(users.findUserById(dueUser.id)?.deletionScheduledAt).not.toBeNull();
    expect(users.findUserById(dueUser.id)?.status).toBe("active");

    const disabledUser = createVerifiedUser("disabled@example.com");
    await credentials.setPasswordCredential(disabledUser.id, PASSWORD);
    expect(users.scheduleUserDeletion(disabledUser.id, now).ok).toBe(true);
    setStatus(disabledUser.id, "disabled");
    const disabledLogin = await flows.authenticateWithPassword({
      email: disabledUser.email,
      password: PASSWORD,
      now,
    });
    expect(disabledLogin).toMatchObject({ ok: false, reason: "disabled" });
    expect(users.findUserById(disabledUser.id)?.deletionScheduledAt).not.toBeNull();
    expect(users.findUserById(disabledUser.id)?.status).toBe("disabled");
  });

  it("does not cancel at the exact deadline", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    const user = createVerifiedUser("exact-cancel@example.com");
    await credentials.setPasswordCredential(user.id, PASSWORD);
    setScheduledAt(user.id, now);
    const login = await flows.authenticateWithPassword({
      email: user.email,
      password: PASSWORD,
      now,
    });
    expect(login).toEqual({
      ok: false,
      error: AUTH_MESSAGES.accountDeletionDue,
      reason: "deletion_due",
    });
    expect(rawScheduledAt(user.id)).toBe(now.getTime());
  });

  it("Google sign-in cancels before due and disabled accounts stay disabled and scheduled", () => {
    const now = new Date();
    const google = users.upsertUserOnSignIn({ email: "google@example.com", name: "Google" });
    expect(google.ok).toBe(true);
    if (!google.ok) return;
    expect(users.scheduleUserDeletion(google.user.id, now).ok).toBe(true);

    const login = users.upsertUserOnSignIn({ email: google.user.email, name: "Google Again" });
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    expect(login.deletionCancelled).toBe(true);
    expect(login.user.deletionScheduledAt).toBeNull();
    expect(users.findUserById(google.user.id)?.deletionScheduledAt).toBeNull();

    const disabled = users.upsertUserOnSignIn({ email: "disabled-google@example.com" });
    expect(disabled.ok).toBe(true);
    if (!disabled.ok) return;
    expect(users.scheduleUserDeletion(disabled.user.id, now).ok).toBe(true);
    setStatus(disabled.user.id, "disabled");
    const refused = users.upsertUserOnSignIn({ email: disabled.user.email });
    expect(refused).toEqual({
      ok: false,
      user: null,
      created: false,
      reason: "disabled",
    });
    const row = users.findUserById(disabled.user.id);
    expect(row?.status).toBe("disabled");
    expect(row?.deletionScheduledAt).not.toBeNull();

    const dueGoogle = users.upsertUserOnSignIn({
      email: "due-google@example.com",
      name: "Test Person",
    });
    expect(dueGoogle.ok).toBe(true);
    if (!dueGoogle.ok) return;
    expect(users.scheduleUserDeletion(dueGoogle.user.id, now).ok).toBe(true);
    const dueRefused = users.upsertUserOnSignIn({
      email: dueGoogle.user.email,
      name: "Should Not Apply",
      now: new Date(now.getTime() + 25 * 60 * 60 * 1000),
    });
    expect(dueRefused).toEqual({
      ok: false,
      user: null,
      created: false,
      reason: "deletion_due",
    });
    const dueRow = users.findUserById(dueGoogle.user.id);
    expect(dueRow?.deletionScheduledAt).not.toBeNull();
    expect(dueRow?.name).toBe("Test Person");
  });
});

describe("account-purge job", () => {
  it("is registered globally every 10 minutes", async () => {
    const { getJob } = await import("@/server/jobs/registry");
    const job = getJob("account-purge");
    expect(job).toBeTruthy();
    expect(job?.cron).toBe("*/10 * * * *");
    expect(job?.perUser).toBe(false);
  });

  it("leaves accounts whose cooling-off is not due", async () => {
    const now = new Date();
    const user = createVerifiedUser("not-due@example.com");
    expect(users.scheduleUserDeletion(user.id, now).ok).toBe(true);
    const result = await deletion.purgeDueAccountDeletions(now);
    expect(result.purged).toBe(0);
    expect(users.findUserById(user.id)).not.toBeNull();
    expect(outboxRows("account_deleted")).toHaveLength(0);
  });

  it("purges due accounts, closes the user DB, queues account_deleted and is idempotent", async () => {
    const now = new Date();
    const user = createVerifiedUser("due-purge@example.com", "Due Person");
    fs.mkdirSync(path.dirname(user.dbPath), { recursive: true });
    const opened = context.openUserDb(user.id);
    expect(fs.existsSync(opened.path)).toBe(true);
    expect(
      users.scheduleUserDeletion(user.id, new Date(now.getTime() - 25 * 60 * 60 * 1000)).ok,
    ).toBe(true);

    const result = await deletion.purgeDueAccountDeletions(now);
    expect(result).toMatchObject({ purged: 1, skippedOwner: 0 });
    expect(users.findUserById(user.id)).toBeNull();
    expect(fs.existsSync(user.dbPath)).toBe(false);
    const mails = outboxRows("account_deleted");
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      toEmail: user.email,
      template: "account_deleted",
      userId: user.id,
    });
    expect(mails[0].variablesJson).toContain("Due Person");

    const again = await deletion.purgeDueAccountDeletions(now);
    expect(again.purged).toBe(0);
    expect(outboxRows("account_deleted")).toHaveLength(1);
  });

  it("never purges the owner while other users exist", async () => {
    const now = new Date();
    const owner = users.ensureOwner();
    const other = createVerifiedUser("other@example.com");
    client.systemDb
      .update(schema.users)
      .set({ deletionScheduledAt: new Date(now.getTime() - 25 * 60 * 60 * 1000) })
      .where(eq(schema.users.id, owner.id))
      .run();

    const result = await deletion.purgeDueAccountDeletions(now);
    expect(result.purged).toBe(0);
    expect(result.skippedOwner).toBe(1);
    expect(users.findUserById(owner.id)).not.toBeNull();
    expect(users.findUserById(other.id)).not.toBeNull();
    expect(outboxRows("account_deleted")).toHaveLength(0);
  });
});

describe("account-purge due selection", () => {
  it("purges only non-null scheduled accounts at or before now and excludes demo, future and unscheduled disabled accounts", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    const nullUser = insertUserRow({ email: "null@example.com", deletionScheduledAt: null });
    const future = insertUserRow({
      email: "future@example.com",
      deletionScheduledAt: new Date(now.getTime() + 1),
    });
    const exact = insertUserRow({ email: "exact@example.com", deletionScheduledAt: now });
    const past = insertUserRow({
      email: "past@example.com",
      deletionScheduledAt: new Date(now.getTime() - 1),
    });
    const zero = insertUserRow({ email: "zero@example.com", deletionScheduledAt: new Date(0) });
    const negative = insertUserRow({
      email: "negative@example.com",
      deletionScheduledAt: new Date(-1),
    });
    const disabled = insertUserRow({
      email: "disabled@example.com",
      status: "disabled",
      deletionScheduledAt: null,
    });
    const demo = insertUserRow({
      id: "demo-due-user",
      email: "demo-due@demo.lifevels.invalid",
      deletionScheduledAt: new Date(now.getTime() - 60_000),
    });
    const owner = insertUserRow({
      id: "owner-due-user",
      email: "owner-due@example.com",
      role: "owner",
      deletionScheduledAt: new Date(now.getTime() - 60_000),
    });

    const due = users.listUsersDueForDeletion(now).map((row) => row.id);
    expect(new Set(due)).toEqual(new Set([exact, past, zero, negative, owner]));
    expect(due).not.toContain(nullUser);
    expect(due).not.toContain(future);
    expect(due).not.toContain(disabled);
    expect(due).not.toContain(demo);

    const result = await deletion.purgeDueAccountDeletions(now);
    expect(result).toEqual({ purged: 4, skippedOwner: 1, skippedMissing: 0, failed: 0 });
    for (const id of [exact, past, zero, negative]) {
      expect(users.findUserById(id)).toBeNull();
    }
    for (const id of [nullUser, future, disabled, demo, owner]) {
      expect(users.findUserById(id)).not.toBeNull();
    }
    const mails = outboxRows("account_deleted");
    expect(mails).toHaveLength(4);
    expect(mails.map((row) => row.userId)).not.toContain(owner);
  });

  it("compares the stored millisecond timestamp, not seconds, and purges at the exact deadline", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    const user = createVerifiedUser("units@example.com");
    expect(users.scheduleUserDeletion(user.id, now).ok).toBe(true);
    const deadline = now.getTime() + users.DELETION_COOLING_OFF_MS;
    const stored = rawScheduledAt(user.id);
    expect(stored).toBe(deadline);
    expect(stored).toBeGreaterThan(1_000_000_000_000);

    const early = await deletion.purgeDueAccountDeletions(new Date(deadline - 1));
    expect(early.purged).toBe(0);
    expect(users.findUserById(user.id)).not.toBeNull();

    const onTime = await deletion.purgeDueAccountDeletions(new Date(deadline));
    expect(onTime.purged).toBe(1);
    expect(users.findUserById(user.id)).toBeNull();
  });

  it("is idempotent when two purge runs overlap", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    const first = insertUserRow({
      email: "overlap-one@example.com",
      deletionScheduledAt: new Date(now.getTime() - 60_000),
    });
    const second = insertUserRow({
      email: "overlap-two@example.com",
      deletionScheduledAt: new Date(now.getTime() - 30_000),
    });

    const results = await Promise.all([
      deletion.purgeDueAccountDeletions(now),
      deletion.purgeDueAccountDeletions(now),
    ]);
    expect(results[0].purged + results[1].purged).toBe(2);
    expect(results.reduce((sum, r) => sum + r.failed, 0)).toBe(0);
    expect(users.findUserById(first)).toBeNull();
    expect(users.findUserById(second)).toBeNull();
    const mails = outboxRows("account_deleted");
    expect(mails).toHaveLength(2);
    expect(new Set(mails.map((row) => row.userId))).toEqual(new Set([first, second]));
  });

  it("keeps going when deleting one due account fails and retries it on the next run", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    const bad = insertUserRow({
      email: "bad@example.com",
      deletionScheduledAt: new Date(now.getTime() - 60_000),
    });
    const good = insertUserRow({
      email: "good@example.com",
      deletionScheduledAt: new Date(now.getTime() - 30_000),
    });
    client.systemSqlite.exec(
      `create trigger fail_due_delete before delete on users when old.id = '${bad}' begin select raise(abort, 'boom'); end;`,
    );
    try {
      const result = await deletion.purgeDueAccountDeletions(now);
      expect(result).toEqual({ purged: 1, skippedOwner: 0, skippedMissing: 0, failed: 1 });
      expect(users.findUserById(bad)).not.toBeNull();
      expect(users.findUserById(good)).toBeNull();
      const mails = outboxRows("account_deleted");
      expect(mails).toHaveLength(1);
      expect(mails[0].userId).toBe(good);
    } finally {
      client.systemSqlite.exec("drop trigger if exists fail_due_delete");
    }

    const retry = await deletion.purgeDueAccountDeletions(now);
    expect(retry).toEqual({ purged: 1, skippedOwner: 0, skippedMissing: 0, failed: 0 });
    expect(users.findUserById(bad)).toBeNull();
    expect(outboxRows("account_deleted")).toHaveLength(2);
  });
});
