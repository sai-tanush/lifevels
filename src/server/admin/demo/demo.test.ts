import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-demo-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.BACKUP_DIR = path.join(tmpDir, "backups");
process.env.SESSION_SECRET = "admin-demo-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";
delete process.env.MAX_USERS;
delete process.env.OWNER_EMAIL;
process.env.ALLOWED_EMAILS = "";

type DemoModule = typeof import("./index");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");
type UsersModule = typeof import("@/server/system/users");
type ContextModule = typeof import("@/server/db/context");
type OverviewModule = typeof import("@/server/admin/overview");
type AnalyticsModule = typeof import("@/server/admin/activity/analytics");
type ErrorsModule = typeof import("@/server/admin/errors/queries");
type ErrorsRecordModule = typeof import("@/server/admin/errors/record");
type MiniCatalogModule = typeof import("@/server/admin/activity/catalog");
type OutboxModule = typeof import("@/server/email/outbox");
type BackupsModule = typeof import("@/server/jobs/backups");
type EmailAdminModule = typeof import("@/server/admin/system/email");
type AuthFlowsModule = typeof import("@/server/auth/account-flows");
type CacheModule = typeof import("@/server/system/user-cache");

let demo: DemoModule;
let client: ClientModule;
let schema: SchemaModule;
let usersMod: UsersModule;
let context: ContextModule;
let overview: OverviewModule;
let analytics: AnalyticsModule;
let errorQueries: ErrorsModule;
let errorRecord: ErrorsRecordModule;
let catalog: MiniCatalogModule;
let outbox: OutboxModule;
let backups: BackupsModule;
let emailAdmin: EmailAdminModule;
let authFlows: AuthFlowsModule;
let cache: CacheModule;
let migrate: typeof import("@/server/db/migrate").runMigrations;

const NOW = new Date();
const OWNER_ID = "real-owner";
const REAL_ID = "real-member";

function resetTables(): void {
  for (const table of [
    schema.appErrorHits,
    schema.appErrors,
    schema.activityDaily,
    schema.activityEvents,
    schema.loginEvents,
    schema.userPresence,
    schema.agentRuns,
    schema.jobRunsSystem,
    schema.emailOutbox,
    schema.apiTokens,
    schema.authTokens,
    schema.userCredentials,
    schema.authAttempts,
    schema.adminAudit,
    schema.systemSettings,
    schema.users,
  ]) {
    client.systemDb.delete(table).run();
  }
}

function addRealRows(): void {
  const usersDir = process.env.USERS_DIR!;
  fs.mkdirSync(usersDir, { recursive: true });
  const now = new Date(Number(NOW) - 60 * 60 * 1000);
  client.systemDb
    .insert(schema.users)
    .values([
      {
        id: OWNER_ID,
        email: "owner@example.com",
        name: "Real Owner",
        image: null,
        dbPath: path.join(tmpDir, "planner.db"),
        role: "owner",
        status: "active",
        createdAt: now,
        emailVerifiedAt: now,
        lastLoginAt: now,
        sessionVersion: 0,
      },
      {
        id: REAL_ID,
        email: "real.member@example.com",
        name: "Real Member",
        image: null,
        dbPath: path.join(usersDir, `${REAL_ID}.db`),
        role: "member",
        status: "active",
        createdAt: now,
        emailVerifiedAt: now,
        lastLoginAt: now,
        sessionVersion: 0,
      },
    ])
    .run();
  client.systemDb
    .insert(schema.userPresence)
    .values({
      userId: REAL_ID,
      lastSeenAt: new Date(Number(NOW) - 30 * 60 * 1000),
      area: "Tasks",
      device: "desktop",
      updatedAt: NOW,
    })
    .run();
  client.systemDb
    .insert(schema.loginEvents)
    .values({
      id: "real-login-1",
      userId: REAL_ID,
      emailMasked: "r***@example.com",
      method: "password",
      success: true,
      reason: "ok",
      ipTrunc: "203.0.113.0/24",
      uaFamily: "Chrome desktop",
      createdAt: now,
    })
    .run();
  client.systemDb
    .insert(schema.activityEvents)
    .values({
      id: "real-activity-1",
      userId: REAL_ID,
      area: "Tasks",
      action: "task.created",
      createdAt: now,
    })
    .run();
  client.systemDb
    .insert(schema.activityDaily)
    .values({
      userId: REAL_ID,
      day: "2026-12-24",
      area: "Tasks",
      count: 1,
      updatedAt: NOW,
    })
    .run();
  client.systemDb
    .insert(schema.appErrors)
    .values({
      id: "real-error-1",
      fingerprint: "real-fp-1",
      source: "client",
      name: "Error",
      messageRedacted: "Real error",
      stackRedacted: "Route: /tasks",
      count: 1,
      firstSeen: now,
      lastSeen: now,
      affectedUsers: 1,
      status: "open",
    })
    .run();
  client.systemDb
    .insert(schema.appErrorHits)
    .values({ id: "real-hit-1", errorId: "real-error-1", userId: REAL_ID, at: now })
    .run();
  client.systemDb
    .insert(schema.agentRuns)
    .values({
      id: "real-run-1",
      userId: REAL_ID,
      provider: "openai_compatible",
      model: "gpt-4o-mini",
      status: "ok",
      latencyMs: 500,
      tokensIn: 10,
      tokensOut: 5,
      createdAt: now,
    })
    .run();
  client.systemDb
    .insert(schema.jobRunsSystem)
    .values({
      id: "real-job-1",
      jobName: "nightly-backup",
      userId: null,
      startedAt: now,
      finishedAt: now,
      status: "success",
      messageRedacted: "real backup",
    })
    .run();
  client.systemDb
    .insert(schema.emailOutbox)
    .values({
      id: "real-mail-1",
      toEmail: "real.member@example.com",
      template: "welcome",
      variablesJson: "{}",
      userId: REAL_ID,
      status: "sent",
      attempts: 1,
      nextAttemptAt: now,
      createdAt: now,
      sentAt: now,
    })
    .run();
  client.systemDb
    .insert(schema.adminAudit)
    .values({
      id: "real-audit-1",
      actorId: OWNER_ID,
      action: "user.enable",
      targetType: "user",
      targetId: REAL_ID,
      detailJson: "{}",
      ipTrunc: "203.0.113.0/24",
      createdAt: now,
    })
    .run();
}

function realRowCounts() {
  return {
    users: client.systemDb
      .select()
      .from(schema.users)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    presence: client.systemDb
      .select()
      .from(schema.userPresence)
      .all()
      .filter((row) => !row.userId.startsWith("demo-")),
    logins: client.systemDb
      .select()
      .from(schema.loginEvents)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    events: client.systemDb
      .select()
      .from(schema.activityEvents)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    daily: client.systemDb
      .select()
      .from(schema.activityDaily)
      .all()
      .filter((row) => !row.userId.startsWith("demo-")),
    errors: client.systemDb
      .select()
      .from(schema.appErrors)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    hits: client.systemDb
      .select()
      .from(schema.appErrorHits)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    runs: client.systemDb
      .select()
      .from(schema.agentRuns)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    jobs: client.systemDb
      .select()
      .from(schema.jobRunsSystem)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    outbox: client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .filter((row) => !row.id.startsWith("demo-")),
    audit: client.systemDb
      .select()
      .from(schema.adminAudit)
      .all()
      .filter((row) => !row.action.startsWith("admin.demo.")),
  };
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  migrate = (await import("@/server/db/migrate")).runMigrations;
  migrate();
  demo = await import("./index");
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
  usersMod = await import("@/server/system/users");
  context = await import("@/server/db/context");
  overview = await import("@/server/admin/overview");
  analytics = await import("@/server/admin/activity/analytics");
  errorQueries = await import("@/server/admin/errors/queries");
  errorRecord = await import("@/server/admin/errors/record");
  catalog = await import("@/server/admin/activity/catalog");
  outbox = await import("@/server/email/outbox");
  backups = await import("@/server/jobs/backups");
  emailAdmin = await import("@/server/admin/system/email");
  authFlows = await import("@/server/auth/account-flows");
  cache = await import("@/server/system/user-cache");
});

beforeEach(() => {
  context.closeAllUserDbs();
  cache.clearUserCache();
  resetTables();
  addRealRows();
  delete process.env.MAX_USERS;
  process.env.SIGNUP_MODE = "open";
  fs.rmSync(process.env.BACKUP_DIR!, { recursive: true, force: true });
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin demo data service", () => {
  it("seeds a believable, marked set and reports status/counts", () => {
    const result = demo.seedAdminDemoData({ now: NOW, actorId: OWNER_ID, ip: "203.0.113.9" });
    expect(result.ok).toBe(true);
    const status = demo.getAdminDemoStatus();
    expect(status.loaded).toBe(true);
    expect(status.counts.users).toBe(12);
    expect(status.counts.presence).toBe(12);
    expect(status.counts.loginEvents).toBeGreaterThan(40);
    expect(status.counts.activityEvents).toBeGreaterThan(200);
    expect(status.counts.activityDaily).toBeGreaterThan(60);
    expect(status.counts.appErrors).toBeGreaterThanOrEqual(8);
    expect(status.counts.appErrors).toBeLessThanOrEqual(10);
    expect(status.counts.appErrorHits).toBeGreaterThan(20);
    expect(status.counts.agentRuns).toBeGreaterThanOrEqual(12);
    expect(status.counts.jobRunRows).toBeGreaterThanOrEqual(4);
    expect(status.counts.emailOutbox).toBeGreaterThanOrEqual(3);

    const demoUsers = client.systemDb
      .select()
      .from(schema.users)
      .all()
      .filter((row) => row.id.startsWith("demo-"));
    expect(demoUsers).toHaveLength(12);
    for (const user of demoUsers) {
      expect(user.id.startsWith("demo-")).toBe(true);
      expect(user.email.endsWith("@demo.planvell.invalid")).toBe(true);
      expect(user.role).toBe("member");
      expect(user.dbPath.startsWith(process.env.USERS_DIR!)).toBe(true);
      expect(fs.existsSync(user.dbPath)).toBe(false);
    }
    expect(demoUsers.filter((user) => user.status === "disabled")).toHaveLength(1);
    expect(demoUsers.filter((user) => user.emailVerifiedAt === null).length).toBeGreaterThanOrEqual(
      2,
    );
    expect(
      client.systemDb
        .select()
        .from(schema.userCredentials)
        .all()
        .filter((row) => row.userId.startsWith("demo-")),
    ).toHaveLength(0);

    const errors = client.systemDb.select().from(schema.appErrors).all();
    expect(new Set(errors.map((row) => row.status))).toEqual(
      new Set(["open", "resolved", "ignored"]),
    );
    expect(errors.filter((row) => errorRecord.isRegressed(row))).toHaveLength(1);
    expect(errorQueries.countAdminErrors().total).toBe(errors.length);

    const runs = client.systemDb.select().from(schema.agentRuns).all();
    expect(new Set(runs.map((row) => row.provider)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(runs.map((row) => row.model)).size).toBeGreaterThanOrEqual(2);
    const runStatuses = new Set(runs.map((row) => row.status));
    expect(runStatuses.has("ok")).toBe(true);
    expect(runStatuses.has("error")).toBe(true);
    expect(runStatuses.has("capped")).toBe(true);
    expect(runs.some((row) => (row.latencyMs ?? 0) > 0)).toBe(true);

    const jobs = client.systemDb.select().from(schema.jobRunsSystem).all();
    expect(jobs.some((row) => row.status === "error")).toBe(true);

    const mails = client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .filter((row) => row.id.startsWith("demo-"));
    expect(mails.length).toBeGreaterThanOrEqual(3);
    expect(mails.every((row) => ["sent", "failed", "dead"].includes(row.status))).toBe(true);
    expect(mails.every((row) => row.variablesJson === "{}")).toBe(true);
    expect(mails.some((row) => row.status === "dead")).toBe(true);
    expect(mails.some((row) => row.status === "failed")).toBe(true);
    expect(mails.some((row) => row.status === "sent")).toBe(true);
    expect(mails.every((row) => row.toEmail.endsWith("@demo.planvell.invalid"))).toBe(true);

    const live = overview.getAdminOverview(NOW);
    expect(live.onlineUsers).toHaveLength(3);
    expect(live.activeNow).toBe(3);
    expect(live.failedSignInsLast24h).toBeGreaterThan(0);
    expect(live.totalUsers).toBe(14);
    expect(live.signupsLast7Days).toBeGreaterThan(0);

    const usageAnalytics = analytics.getActivityAnalytics(NOW);
    expect(usageAnalytics.usage.dau).toBeGreaterThan(0);
    expect(usageAnalytics.usage.wau).toBeGreaterThan(0);
    expect(usageAnalytics.usage.mau).toBeGreaterThanOrEqual(8);
    expect(usageAnalytics.peakHours.total).toBeGreaterThan(0);
    expect(usageAnalytics.topAreasThisWeek.length).toBeGreaterThan(2);
    expect(usageAnalytics.retention.cohorts.some((cohort) => cohort.size > 0)).toBe(true);
    expect(
      new Set(
        client.systemDb
          .select()
          .from(schema.users)
          .all()
          .map((row) => row.createdAt.getTime()),
      ).size,
    ).toBeGreaterThan(8);

    const eventAreas = new Set(
      client.systemDb
        .select()
        .from(schema.activityEvents)
        .all()
        .filter((row) => row.id.startsWith("demo-"))
        .map((row) => row.area),
    );
    for (const area of catalog.ACTIVITY_AREAS) {
      if (area === "Admin") continue;
      expect(eventAreas.has(area), `area ${area} covered`).toBe(true);
    }

    // Every demo row is marked by a demo user id or a demo key prefix.
    for (const row of client.systemDb
      .select()
      .from(schema.userPresence)
      .all()
      .filter((r) => r.userId.startsWith("demo-"))) {
      expect(row.userId.startsWith("demo-")).toBe(true);
    }
    for (const row of client.systemDb
      .select()
      .from(schema.loginEvents)
      .all()
      .filter((r) => r.id.startsWith("demo-"))) {
      expect(row.id.startsWith("demo-") || (row.userId ?? "").startsWith("demo-")).toBe(true);
    }
    for (const row of client.systemDb
      .select()
      .from(schema.appErrorHits)
      .all()
      .filter((r) => r.id.startsWith("demo-"))) {
      expect(row.id.startsWith("demo-") && row.errorId.startsWith("demo-")).toBe(true);
      expect((row.userId ?? "").startsWith("demo-")).toBe(true);
    }
    for (const row of client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .filter((r) => r.id.startsWith("demo-"))) {
      expect((row.userId ?? "").startsWith("demo-")).toBe(true);
    }

    const seedAudit = client.systemDb
      .select()
      .from(schema.adminAudit)
      .all()
      .find((row) => row.action === "admin.demo.seed");
    expect(seedAudit).toMatchObject({
      actorId: OWNER_ID,
      targetType: "demo_data",
      targetId: "demo_data",
      ipTrunc: "203.0.113.0/24",
    });
    expect(seedAudit?.detailJson).not.toContain("demo.planvell.invalid");
  });

  it("is idempotent and replaces prior demo rows without touching real rows", () => {
    const before = realRowCounts();
    demo.seedAdminDemoData({ now: NOW, actorId: OWNER_ID });
    const first = demo.getAdminDemoStatus();
    const firstUsers = client.systemDb
      .select()
      .from(schema.users)
      .all()
      .filter((row) => row.id.startsWith("demo-"));
    const firstErrors = client.systemDb
      .select()
      .from(schema.appErrors)
      .all()
      .filter((row) => row.id.startsWith("demo-"));
    expect(firstUsers).toHaveLength(12);
    expect(firstErrors.length).toBeGreaterThanOrEqual(8);

    demo.seedAdminDemoData({ now: NOW, actorId: OWNER_ID });
    const second = demo.getAdminDemoStatus();
    expect(second.counts).toEqual(first.counts);
    expect(
      client.systemDb
        .select()
        .from(schema.users)
        .all()
        .filter((row) => row.id.startsWith("demo-")),
    ).toHaveLength(12);
    expect(realRowCounts()).toEqual(before);

    const removed = demo.removeAdminDemoData({ now: NOW, actorId: OWNER_ID });
    expect(removed.ok).toBe(true);
    expect(removed.removed.users).toBe(12);
    expect(demo.getAdminDemoStatus()).toEqual({
      loaded: false,
      counts: {
        users: 0,
        presence: 0,
        loginEvents: 0,
        activityEvents: 0,
        activityDaily: 0,
        appErrors: 0,
        appErrorHits: 0,
        agentRuns: 0,
        jobRunRows: 0,
        emailOutbox: 0,
      },
    });
    expect(realRowCounts()).toEqual(before);
    expect(
      client.systemDb
        .select()
        .from(schema.users)
        .all()
        .filter((row) => row.id === OWNER_ID),
    ).toHaveLength(1);
    expect(
      client.systemDb
        .select()
        .from(schema.users)
        .all()
        .filter((row) => row.id === REAL_ID),
    ).toHaveLength(1);

    const auditActions = client.systemDb
      .select()
      .from(schema.adminAudit)
      .all()
      .map((row) => row.action);
    expect(auditActions).toEqual(
      expect.arrayContaining(["admin.demo.seed", "admin.demo.remove", "user.enable"]),
    );
  });

  it("clears caches on remove and leaves no demo per-user database files", () => {
    demo.seedAdminDemoData({ now: NOW, actorId: OWNER_ID });
    const demoUser = usersMod.findUserById("demo-meera");
    expect(demoUser).not.toBeNull();
    if (!demoUser) return;
    cache.setCachedUser(demoUser.id, demoUser);
    expect(cache.getCachedUser(demoUser.id).hit).toBe(true);

    demo.removeAdminDemoData({ now: NOW, actorId: OWNER_ID });
    expect(cache.getCachedUser("demo-meera").hit).toBe(false);
    expect(usersMod.findUserById("demo-meera")).toBeNull();
    for (const member of ["demo-meera", "demo-rohan", "demo-dev"]) {
      for (const suffix of ["", "-wal", "-shm"]) {
        expect(fs.existsSync(path.join(process.env.USERS_DIR!, `${member}.db${suffix}`))).toBe(
          false,
        );
      }
    }
  });
});

describe("admin demo safety", () => {
  it("demo accounts can never sign in and are skipped by active-user/job loops", async () => {
    demo.seedAdminDemoData({ now: NOW, actorId: OWNER_ID });
    const demoUser = usersMod.findUserById("demo-meera");
    expect(demoUser).not.toBeNull();
    if (!demoUser) return;

    const passwordResult = await authFlows.authenticateWithPassword({
      email: demoUser.email,
      password: "demo-password-123",
    });
    expect(passwordResult.ok).toBe(false);
    await expect(
      authFlows.authenticateWithPassword({
        email: "demo-meera@demo.planvell.invalid",
        password: "x",
      }),
    ).resolves.toMatchObject({ ok: false });

    expect(usersMod.upsertUserOnSignIn({ email: demoUser.email })).toEqual({
      ok: false,
      user: null,
      created: false,
      reason: "not_allowed",
    });
    expect(usersMod.resolveNewAccountPolicy(demoUser.email)).toEqual({
      ok: false,
      reason: "not_allowed",
    });

    const active = usersMod.listActiveUsers();
    expect(active.some((user) => user.id.startsWith("demo-"))).toBe(false);
    expect(active.some((user) => user.id === REAL_ID)).toBe(true);

    const visited: string[] = [];
    let demoError: unknown = null;
    try {
      context.openUserDb("demo-meera");
    } catch (error) {
      demoError = error;
    }
    expect(demoError).not.toBeNull();
    expect(fs.existsSync(path.join(process.env.USERS_DIR!, "demo-meera.db"))).toBe(false);

    const run = await context.forEachUserDb(async (userDb) => {
      visited.push(userDb.userId ?? "");
    });
    expect(run.failed).toBe(0);
    expect(visited).toEqual(expect.arrayContaining([OWNER_ID, REAL_ID]));
    expect(visited.some((id) => id.startsWith("demo-"))).toBe(false);
    const defaults = client.systemDb.select().from(schema.users).all();
    expect(defaults.some((user) => user.id.startsWith("demo-") && fs.existsSync(user.dbPath))).toBe(
      false,
    );
  });

  it("MAX_USERS and owner self-delete safety ignore demo accounts", () => {
    demo.seedAdminDemoData({ now: NOW, actorId: OWNER_ID });
    process.env.SIGNUP_MODE = "open";
    process.env.MAX_USERS = "3";
    expect(usersMod.resolveNewAccountPolicy("new.real@example.com")).toEqual({
      ok: true,
      email: "new.real@example.com",
      isOwner: false,
    });
    // One more real account fills the real cap; demo accounts do not count.
    const second = usersMod.createUserAccount({
      email: "second.real@example.com",
      emailVerifiedAt: NOW,
    });
    expect(second.ok).toBe(true);
    expect(usersMod.resolveNewAccountPolicy("third.real@example.com")).toEqual({
      ok: false,
      reason: "max_users",
    });

    // With only the owner left as a real account, demo rows do not block deletion.
    if (second.ok) usersMod.deleteUserAccount(second.user.id);
    expect(usersMod.deleteUserAccount(REAL_ID)).toMatchObject({ ok: true });
    expect(usersMod.deleteUserAccount(OWNER_ID)).toMatchObject({ ok: true });
    expect(usersMod.findUserById(OWNER_ID)).toBeNull();
  });

  it("excludes demo accounts from per-user backups and refuses demo mailbox rows", async () => {
    demo.seedAdminDemoData({ now: NOW, actorId: OWNER_ID });
    const realDb = context.openUserDb(REAL_ID);
    fs.mkdirSync(path.dirname(path.join(process.env.USERS_DIR!, "demo-meera.db")), {
      recursive: true,
    });
    const sneaky = new Database(path.join(process.env.USERS_DIR!, "demo-meera.db"));
    try {
      sneaky.exec("create table if not exists demo_metadata (id integer primary key)");
    } finally {
      sneaky.close();
    }
    const backup = await backups.runBackup(NOW);
    const backupIds = backup.users.map((row) => row.id);
    expect(backupIds).toContain(REAL_ID);
    expect(backupIds.some((id) => id.startsWith("demo-"))).toBe(false);
    expect(fs.existsSync(path.join(backup.folder, "users", "demo-meera.db"))).toBe(false);
    expect(fs.existsSync(path.join(backup.folder, "users", `${REAL_ID}.db`))).toBe(true);
    realDb.sqlite.close();

    const beforeOutbox = client.systemDb.select().from(schema.emailOutbox).all().length;
    const enqueued = await outbox.enqueueEmail({
      to: "demo-meera@demo.planvell.invalid",
      template: "welcome",
      variables: { name: "Demo", appUrl: "https://example.com" },
      userId: "demo-meera",
    });
    expect(enqueued.queued).toBe(false);
    expect(client.systemDb.select().from(schema.emailOutbox).all()).toHaveLength(beforeOutbox);

    const deadDemo = client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .find((row) => row.status === "dead");
    expect(deadDemo).toBeDefined();
    if (deadDemo) {
      expect(emailAdmin.retryOutboxRow(deadDemo.id, NOW)).toEqual({
        ok: false,
        reason: "not_retryable",
      });
    }

    // Even a demo outbox row forced to pending is never claimed or sent.
    const demoPending = client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .find((row) => row.id === "demo-mail-reset-rohan");
    expect(demoPending).toBeDefined();
    if (!demoPending) return;
    client.systemDb
      .update(schema.emailOutbox)
      .set({ status: "pending", attempts: 0, nextAttemptAt: new Date(NOW.getTime() - 60_000) })
      .where(eq(schema.emailOutbox.id, demoPending.id))
      .run();
    let providerCalls = 0;
    const result = await outbox.processEmailOutboxAt(NOW, {
      name: "fake",
      async send() {
        providerCalls += 1;
        return { messageId: "should-not-happen" };
      },
    });
    expect(providerCalls).toBe(0);
    expect(result).toEqual({ sent: 0, failed: 0 });
    const stillPending = client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .find((row) => row.id === demoPending.id);
    expect(stillPending?.status).toBe("pending");
  });
});
