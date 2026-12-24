import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";

/**
 * Seeds representative metadata-only demo data for admin screenshots and
 * manual checks. It only writes to the e2e database (./data/e2e.db) or a
 * temporary directory, and refuses every real ./data/planner*.db path.
 */

const PROJECT_ROOT = process.cwd();
const E2E_DB = path.resolve(PROJECT_ROOT, "data/e2e.db");

function normalize(raw: string): string {
  return raw.replace(/\\/g, "/");
}

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function tempRoots(): string[] {
  const roots = new Set<string>(["/tmp", "/private/tmp", os.tmpdir()]);
  try {
    roots.add(fs.realpathSync(os.tmpdir()));
  } catch {
    // best effort
  }
  return Array.from(roots);
}

function assertSafeTarget(raw: string, resolved: string, label: string): void {
  const normalized = normalize(resolved);
  if (
    /(^|\/)data\/planner[^/]*\.db$/i.test(normalize(raw)) ||
    /(^|\/)data\/planner-users(\/|$)/i.test(normalized)
  ) {
    throw new Error(
      `Refusing to write admin demo data into ${raw} (${label}). Use ./data/e2e.db or a temp directory.`,
    );
  }
  const inProject = isInside(PROJECT_ROOT, resolved);
  if (inProject) {
    if (resolved === E2E_DB || isInside(path.resolve(PROJECT_ROOT, "data/e2e-users"), resolved))
      return;
    if (resolved === path.resolve(PROJECT_ROOT, "data/e2e-backups")) return;
    if (resolved === path.resolve(PROJECT_ROOT, "data/e2e.db.system.db")) return;
    throw new Error(
      `Refusing to write admin demo data into ${raw} (${label}). Only ./data/e2e.db or a temp directory is allowed.`,
    );
  }
  if (!tempRoots().some((root) => isInside(root, resolved))) {
    throw new Error(
      `Refusing to write admin demo data into ${raw} (${label}). Only ./data/e2e.db or a temp directory is allowed.`,
    );
  }
}

const rawDb = process.env.DATABASE_PATH?.trim() || "./data/e2e.db";
const dbPath = path.resolve(PROJECT_ROOT, rawDb);
const systemPath = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(PROJECT_ROOT, process.env.SYSTEM_DATABASE_PATH.trim())
  : dbPath.replace(/\.db$/i, ".system.db");
const usersDir = process.env.USERS_DIR?.trim()
  ? path.resolve(PROJECT_ROOT, process.env.USERS_DIR.trim())
  : dbPath.replace(/\.db$/i, "-users");
const defaultBackups =
  dbPath === E2E_DB
    ? path.resolve(PROJECT_ROOT, "data/e2e-backups")
    : path.join(path.dirname(dbPath), "backups");
const backupsDir = process.env.BACKUP_DIR?.trim()
  ? path.resolve(PROJECT_ROOT, process.env.BACKUP_DIR.trim())
  : defaultBackups;

assertSafeTarget(rawDb, dbPath, "DATABASE_PATH");
assertSafeTarget(
  process.env.SYSTEM_DATABASE_PATH?.trim() || rawDb,
  systemPath,
  "SYSTEM_DATABASE_PATH",
);
assertSafeTarget(process.env.USERS_DIR?.trim() || rawDb, usersDir, "USERS_DIR");
assertSafeTarget(process.env.BACKUP_DIR?.trim() || defaultBackups, backupsDir, "BACKUP_DIR");

function resetPath(target: string): void {
  for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(`${target}${suffix}`, { force: true });
}
resetPath(dbPath);
resetPath(systemPath);
fs.rmSync(usersDir, { recursive: true, force: true });
fs.rmSync(backupsDir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
fs.mkdirSync(usersDir, { recursive: true });
fs.mkdirSync(backupsDir, { recursive: true });

process.env.DATABASE_PATH = dbPath;
process.env.SYSTEM_DATABASE_PATH = systemPath;
process.env.USERS_DIR = usersDir;
process.env.BACKUP_DIR = backupsDir;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const now = new Date();
const ago = (ms: number) => new Date(now.getTime() - ms);
const istDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

function createDemoUserDb(file: string, rows: number): void {
  const sqlite = new Database(file);
  try {
    sqlite.exec("create table demo_metadata (id integer primary key, note text)");
    const insert = sqlite.prepare("insert into demo_metadata (note) values (?)");
    const seed = sqlite.transaction((count: number) => {
      for (let index = 0; index < count; index += 1) {
        insert.run(`Demo row ${index} ${"·".repeat(12)}`);
      }
    });
    seed(rows);
    sqlite.pragma("wal_checkpoint(TRUNCATE)");
  } finally {
    sqlite.close();
  }
}

async function main(): Promise<void> {
  const { runSystemMigrations } = await import("../src/server/system/migrate");
  runSystemMigrations();
  const { runMigrations } = await import("../src/server/db/migrate");
  runMigrations();
  const { seedDefaults } = await import("../src/server/db/seed");
  seedDefaults();

  const { systemDb } = await import("../src/server/system/client");
  const schema = await import("../src/server/system/schema");

  const PASSWORD_HASH = bcrypt.hashSync("demo-password-123", 4);
  const ownerId = "demo-owner";
  const meeraId = "demo-meera";
  const rohanId = "demo-rohan";
  const ananyaId = "demo-ananya";
  const kabirId = "demo-kabir";
  const devId = "demo-dev";

  const userRows: Array<typeof schema.users.$inferInsert> = [
    {
      id: ownerId,
      email: "owner@lifevels.app",
      name: "Lifevels Owner",
      image: null,
      dbPath,
      role: "owner",
      status: "active",
      createdAt: ago(90 * DAY_MS),
      lastLoginAt: now,
      emailVerifiedAt: ago(90 * DAY_MS),
      sessionVersion: 0,
    },
    {
      id: meeraId,
      email: "meera.sharma@example.com",
      name: "Meera Sharma",
      image: null,
      dbPath: path.join(usersDir, `${meeraId}.db`),
      role: "member",
      status: "active",
      createdAt: ago(26 * DAY_MS),
      lastLoginAt: ago(2 * 60_000),
      emailVerifiedAt: ago(26 * DAY_MS),
      sessionVersion: 2,
    },
    {
      id: rohanId,
      email: "rohan.patel@example.com",
      name: "Rohan Patel",
      image: "https://lh3.googleusercontent.com/a/demo-rohan=s96-c",
      dbPath: path.join(usersDir, `${rohanId}.db`),
      role: "member",
      status: "active",
      createdAt: ago(18 * DAY_MS),
      lastLoginAt: ago(15 * 60_000),
      emailVerifiedAt: ago(18 * DAY_MS),
      sessionVersion: 0,
    },
    {
      id: ananyaId,
      email: "ananya.rao@example.com",
      name: "Ananya Rao",
      image: "https://lh3.googleusercontent.com/a/demo-ananya=s96-c",
      dbPath: path.join(usersDir, `${ananyaId}.db`),
      role: "member",
      status: "active",
      createdAt: ago(6 * DAY_MS),
      lastLoginAt: ago(2 * DAY_MS),
      emailVerifiedAt: ago(6 * DAY_MS),
      sessionVersion: 1,
    },
    {
      id: kabirId,
      email: "kabir.singh@example.com",
      name: "Kabir Singh",
      image: "https://lh3.googleusercontent.com/a/demo-kabir=s96-c",
      dbPath: path.join(usersDir, `${kabirId}.db`),
      role: "member",
      status: "active",
      createdAt: ago(2 * DAY_MS),
      lastLoginAt: null,
      emailVerifiedAt: null,
      sessionVersion: 0,
    },
    {
      id: devId,
      email: "dev.malhotra@example.com",
      name: "Dev Malhotra",
      image: "https://lh3.googleusercontent.com/a/demo-dev=s96-c",
      dbPath: path.join(usersDir, `${devId}.db`),
      role: "member",
      status: "disabled",
      createdAt: ago(12 * DAY_MS),
      lastLoginAt: ago(10 * DAY_MS),
      emailVerifiedAt: ago(12 * DAY_MS),
      sessionVersion: 3,
    },
  ];
  systemDb.insert(schema.users).values(userRows).run();

  systemDb
    .insert(schema.userCredentials)
    .values(
      [ownerId, meeraId, ananyaId, devId].map((userId) => ({
        userId,
        passwordHash: PASSWORD_HASH,
      })),
    )
    .run();

  createDemoUserDb(path.join(usersDir, `${meeraId}.db`), 60);
  createDemoUserDb(path.join(usersDir, `${rohanId}.db`), 24);
  createDemoUserDb(path.join(usersDir, `${ananyaId}.db`), 90);
  createDemoUserDb(path.join(usersDir, `${devId}.db`), 40);

  systemDb
    .insert(schema.userPresence)
    .values([
      {
        userId: ownerId,
        lastSeenAt: ago(30_000),
        area: "Dashboard",
        device: "desktop",
        updatedAt: now,
      },
      { userId: meeraId, lastSeenAt: ago(60_000), area: "Tasks", device: "mobile", updatedAt: now },
      {
        userId: rohanId,
        lastSeenAt: ago(3 * 60_000),
        area: "Money",
        device: "desktop",
        updatedAt: now,
      },
      {
        userId: ananyaId,
        lastSeenAt: ago(2 * DAY_MS),
        area: "Habits",
        device: "mobile",
        updatedAt: now,
      },
    ])
    .run();

  const loginRows: Array<typeof schema.loginEvents.$inferInsert> = [];
  const recentFailures: Array<{
    email: string;
    method: "password" | "google" | "owner_password";
    reason:
      "wrong_password" | "unverified" | "disabled" | "rate_limited" | "not_allowed" | "failed";
    minutesAgo: number;
    ip: string;
    ua: string;
  }> = [
    {
      email: "meera.sharma@example.com",
      method: "password",
      reason: "wrong_password",
      minutesAgo: 8,
      ip: "203.0.113.0/24",
      ua: "Chrome desktop",
    },
    {
      email: "ananya.rao@example.com",
      method: "password",
      reason: "unverified",
      minutesAgo: 24,
      ip: "198.51.100.0/24",
      ua: "Safari mobile",
    },
    {
      email: "dev.malhotra@example.com",
      method: "password",
      reason: "disabled",
      minutesAgo: 55,
      ip: "203.0.113.0/24",
      ua: "Chrome desktop",
    },
    {
      email: "rohan.patel@example.com",
      method: "google",
      reason: "not_allowed",
      minutesAgo: 130,
      ip: "192.0.2.0/24",
      ua: "Firefox desktop",
    },
  ];
  for (const [index, failure] of recentFailures.entries()) {
    loginRows.push({
      id: `demo-login-failed-${index}`,
      userId: null,
      emailMasked: maskEmail(failure.email),
      method: failure.method,
      success: false,
      reason: failure.reason,
      ipTrunc: failure.ip,
      uaFamily: failure.ua,
      createdAt: ago(failure.minutesAgo * 60_000),
    });
  }
  for (const [userId, email] of [
    [ownerId, "owner@lifevels.app"],
    [meeraId, "meera.sharma@example.com"],
    [rohanId, "rohan.patel@example.com"],
    [ananyaId, "ananya.rao@example.com"],
  ] as const) {
    loginRows.push({
      id: `demo-login-ok-${userId}`,
      userId,
      emailMasked: maskEmail(email),
      method: userId === ownerId ? "owner_password" : userId === rohanId ? "google" : "password",
      success: true,
      reason: "ok",
      ipTrunc: "203.0.113.0/24",
      uaFamily: "Chrome desktop",
      createdAt: ago(userId === meeraId ? 2 * 60_000 : 15 * 60_000),
    });
  }
  // A couple of weeks of sign-in outcomes for the chart.
  for (let day = 1; day < 14; day += 1) {
    const success = 1 + ((day * 3) % 4);
    for (let index = 0; index < success; index += 1) {
      loginRows.push({
        id: `demo-login-day-${day}-${index}`,
        userId: index % 2 === 0 ? meeraId : rohanId,
        emailMasked:
          index % 2 === 0
            ? maskEmail("meera.sharma@example.com")
            : maskEmail("rohan.patel@example.com"),
        method: index % 2 === 0 ? "password" : "google",
        success: true,
        reason: "ok",
        ipTrunc: "203.0.113.0/24",
        uaFamily: index % 2 === 0 ? "Chrome desktop" : "Safari mobile",
        createdAt: ago(day * DAY_MS + index * HOUR_MS),
      });
    }
    if (day % 3 === 0) {
      loginRows.push({
        id: `demo-login-day-fail-${day}`,
        userId: null,
        emailMasked: maskEmail("rohan.patel@example.com"),
        method: "password",
        success: false,
        reason: "wrong_password",
        ipTrunc: "203.0.113.0/24",
        uaFamily: "Chrome desktop",
        createdAt: ago(day * DAY_MS + 2 * HOUR_MS),
      });
    }
  }
  systemDb.insert(schema.loginEvents).values(loginRows).run();

  // Activity events and daily rollups.
  const actionPair = (
    userId: string,
    area: string,
    action: string,
    createdAt: Date,
  ): typeof schema.activityEvents.$inferInsert => ({
    id: `demo-activity-${userId}-${action}-${createdAt.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    area,
    action,
    createdAt,
  });
  const activityEvents: Array<typeof schema.activityEvents.$inferInsert> = [];
  const dailyCounts = new Map<
    string,
    { userId: string; day: string; area: string; count: number }
  >();
  const addEvent = (userId: string, area: string, action: string, date: Date) => {
    activityEvents.push(actionPair(userId, area, action, date));
    const day = istDate(date);
    const key = `${userId}|${day}|${area}`;
    const existing = dailyCounts.get(key);
    if (existing) existing.count += 1;
    else dailyCounts.set(key, { userId, day, area, count: 1 });
  };
  const actionsByArea: Record<string, string[]> = {
    Tasks: ["task.created", "task.completed", "task.updated"],
    Goals: ["goal.updated", "goal.completed"],
    Habits: ["habit.checked", "habit.logged"],
    Money: ["expense.logged", "savings.logged"],
    Learning: ["learning.logged"],
    Gym: ["gym.logged"],
    Today: ["journal.saved", "win.added"],
    Dashboard: ["page.view"],
    Agent: ["agent.chat", "agent.action"],
  };
  const memberIds = [meeraId, rohanId, ananyaId];
  for (let day = 0; day < 28; day += 1) {
    const count = day < 10 ? 6 + (day % 4) : 2 + (day % 3);
    for (let index = 0; index < count; index += 1) {
      const userId = memberIds[(day + index) % memberIds.length];
      const areas = Object.keys(actionsByArea);
      const area = areas[(day * 2 + index) % areas.length];
      const actions = actionsByArea[area];
      const action = actions[(day + index) % actions.length];
      const hour = 8 + ((day * 3 + index * 5) % 13);
      const date = new Date(now.getTime() - day * DAY_MS);
      date.setHours(hour, (index * 17) % 60, 0, 0);
      addEvent(userId, area, action, date);
    }
  }
  addEvent(meeraId, "Tasks", "task.created", ago(2 * 60_000));
  addEvent(rohanId, "Money", "expense.logged", ago(5 * 60_000));
  addEvent(ananyaId, "Habits", "habit.checked", ago(12 * 60_000));
  addEvent(ownerId, "Dashboard", "page.view", ago(30_000));
  addEvent(meeraId, "Dashboard", "page.view", ago(60_000));
  systemDb.insert(schema.activityEvents).values(activityEvents).run();
  systemDb
    .insert(schema.activityDaily)
    .values(
      Array.from(dailyCounts.values()).map((row) => ({
        userId: row.userId,
        day: row.day,
        area: row.area,
        count: row.count,
        updatedAt: now,
      })),
    )
    .run();

  const errorRows: Array<typeof schema.appErrors.$inferInsert> = [
    {
      id: "demo-error-task-title",
      fingerprint: "demo-fp-task-title",
      source: "client",
      name: "TypeError",
      messageRedacted: "Cannot read properties of undefined (reading 'title')",
      stackRedacted:
        "Route: /tasks?view=today\nTypeError: Cannot read properties of undefined (reading 'title')\n    at TaskList (/app/tasks/page.tsx:42:18)\n    at renderWithHooks (/app/node_modules/react-dom/cjs/react-dom.development.js:1:1)",
      count: 14,
      firstSeen: ago(2 * DAY_MS),
      lastSeen: ago(8 * 60_000),
      affectedUsers: 2,
      status: "open",
      resolvedAt: null,
    },
    {
      id: "demo-error-save-task",
      fingerprint: "demo-fp-save-task",
      source: "server_action",
      name: "Error",
      messageRedacted: "Failed to save task",
      stackRedacted:
        "Route: /tasks\nError: Failed to save task\n    at saveTask (/app/tasks/actions.ts:88:11)",
      count: 3,
      firstSeen: ago(5 * DAY_MS),
      lastSeen: ago(4 * DAY_MS),
      affectedUsers: 1,
      status: "resolved",
      resolvedAt: ago(3 * DAY_MS),
    },
    {
      id: "demo-error-budget",
      fingerprint: "demo-fp-budget",
      source: "route",
      name: "RangeError",
      messageRedacted: "Invalid time value",
      stackRedacted:
        "Route: /finance/budgets\nRangeError: Invalid time value\n    at BudgetList (/app/finance/budgets/page.tsx:27:9)",
      count: 5,
      firstSeen: ago(1 * DAY_MS),
      lastSeen: ago(6 * HOUR_MS),
      affectedUsers: 1,
      status: "open",
      resolvedAt: null,
    },
  ];
  systemDb.insert(schema.appErrors).values(errorRows).run();
  const errorHits: Array<typeof schema.appErrorHits.$inferInsert> = [];
  for (let index = 0; index < 12; index += 1) {
    errorHits.push({
      id: `demo-hit-task-${index}`,
      errorId: "demo-error-task-title",
      userId: index % 2 === 0 ? meeraId : rohanId,
      at: ago((index + 1) * 90 * 60_000),
    });
  }
  for (let index = 0; index < 4; index += 1) {
    errorHits.push({
      id: `demo-hit-budget-${index}`,
      errorId: "demo-error-budget",
      userId: ananyaId,
      at: ago((index + 1) * 3 * HOUR_MS),
    });
  }
  errorHits.push({
    id: "demo-hit-save-task-0",
    errorId: "demo-error-save-task",
    userId: meeraId,
    at: ago(4 * DAY_MS),
  });
  systemDb.insert(schema.appErrorHits).values(errorHits).run();

  const runRows: Array<typeof schema.agentRuns.$inferInsert> = [];
  const runSpecs: Array<{
    userId: string;
    provider: string;
    model: string | null;
    status: "ok" | "error" | "refused" | "capped";
    errorCode: string | null;
    latencyMs: number;
    tools: string[];
    failures?: string[];
    guards?: string[];
    tokensIn: number;
    tokensOut: number;
    autoApplied?: boolean;
    autoAppliedCount?: number;
    proposalsCreated?: number;
    proposalsConfirmed?: number;
    proposalsRejected?: number;
    proposalsUndone?: number;
    dailyCap?: number | null;
    callsToday?: number | null;
    minutesAgo: number;
  }> = [
    {
      userId: meeraId,
      provider: "openai_compatible",
      model: "gpt-4o-mini",
      status: "ok",
      errorCode: null,
      latencyMs: 1240,
      tools: ["add_task", "list_tasks"],
      guards: ["plausibility_ask"],
      tokensIn: 820,
      tokensOut: 310,
      autoApplied: true,
      autoAppliedCount: 2,
      proposalsCreated: 3,
      proposalsConfirmed: 1,
      proposalsRejected: 0,
      proposalsUndone: 1,
      dailyCap: 50,
      callsToday: 6,
      minutesAgo: 12,
    },
    {
      userId: rohanId,
      provider: "anthropic",
      model: "claude-sonnet-4",
      status: "ok",
      errorCode: null,
      latencyMs: 1820,
      tools: ["add_expense", "get_budget_status"],
      guards: ["money_cap"],
      tokensIn: 1100,
      tokensOut: 420,
      autoApplied: false,
      autoAppliedCount: 0,
      proposalsCreated: 2,
      proposalsConfirmed: 2,
      proposalsRejected: 1,
      proposalsUndone: 0,
      dailyCap: 100,
      callsToday: 4,
      minutesAgo: 42,
    },
    {
      userId: ananyaId,
      provider: "openai_compatible",
      model: "gpt-4o-mini",
      status: "capped",
      errorCode: "daily_cap",
      latencyMs: 210,
      tools: [],
      tokensIn: 0,
      tokensOut: 0,
      dailyCap: 20,
      callsToday: 20,
      minutesAgo: 80,
    },
    {
      userId: meeraId,
      provider: "openai",
      model: "gpt-4o",
      status: "error",
      errorCode: "provider_error",
      latencyMs: 5000,
      tools: ["add_task"],
      failures: ["add_task"],
      tokensIn: 640,
      tokensOut: 0,
      dailyCap: 50,
      callsToday: 5,
      minutesAgo: 180,
    },
    {
      userId: rohanId,
      provider: "openai_compatible",
      model: "gpt-4o-mini",
      status: "refused",
      errorCode: "agent_disabled",
      latencyMs: 90,
      tools: [],
      tokensIn: 0,
      tokensOut: 0,
      dailyCap: 100,
      callsToday: 3,
      minutesAgo: 300,
    },
    {
      userId: meeraId,
      provider: "anthropic",
      model: "claude-sonnet-4",
      status: "ok",
      errorCode: null,
      latencyMs: 980,
      tools: ["list_tasks", "add_task"],
      tokensIn: 600,
      tokensOut: 250,
      autoApplied: false,
      autoAppliedCount: 1,
      proposalsCreated: 1,
      proposalsConfirmed: 0,
      proposalsRejected: 0,
      proposalsUndone: 0,
      dailyCap: 50,
      callsToday: 3,
      minutesAgo: 26 * 60,
    },
    {
      userId: rohanId,
      provider: "openai_compatible",
      model: "gpt-4o-mini",
      status: "ok",
      errorCode: null,
      latencyMs: 1350,
      tools: ["add_expense"],
      failures: ["add_expense", "add_expense"],
      tokensIn: 900,
      tokensOut: 380,
      dailyCap: 100,
      callsToday: 2,
      minutesAgo: 30 * 60,
    },
    {
      userId: ananyaId,
      provider: "openai_compatible",
      model: "gpt-4o-mini",
      status: "ok",
      errorCode: null,
      latencyMs: 760,
      tools: ["habit.checked"],
      tokensIn: 410,
      tokensOut: 140,
      dailyCap: 20,
      callsToday: 2,
      minutesAgo: 2 * DAY_MS,
    },
  ];
  for (const [index, spec] of runSpecs.entries()) {
    runRows.push({
      id: `demo-run-${index}`,
      userId: spec.userId,
      provider: spec.provider,
      model: spec.model,
      status: spec.status,
      errorCode: spec.errorCode,
      latencyMs: spec.latencyMs,
      toolNamesJson: JSON.stringify(spec.tools),
      tokensIn: spec.tokensIn,
      tokensOut: spec.tokensOut,
      autoApplied: spec.autoApplied ?? false,
      autoAppliedCount: spec.autoAppliedCount ?? 0,
      proposalsCreated: spec.proposalsCreated ?? 0,
      proposalsConfirmed: spec.proposalsConfirmed ?? 0,
      proposalsRejected: spec.proposalsRejected ?? 0,
      proposalsUndone: spec.proposalsUndone ?? 0,
      toolFailuresJson: JSON.stringify(spec.failures ?? []),
      guardHitsJson: JSON.stringify(spec.guards ?? []),
      dailyCap: spec.dailyCap ?? null,
      callsToday: spec.callsToday ?? null,
      createdAt: ago(spec.minutesAgo * 60_000),
    });
  }
  systemDb.insert(schema.agentRuns).values(runRows).run();

  const tokenRows: Array<typeof schema.apiTokens.$inferInsert> = [
    {
      id: "demo-token-meera",
      userId: meeraId,
      name: "Meera laptop CLI",
      tokenHash: "a".repeat(64),
      prefix: "pvl_demo_meera",
      scopesJson: ["tasks:read", "tasks:write"],
      autoApply: false,
      createdAt: ago(5 * DAY_MS),
      lastUsedAt: ago(3 * HOUR_MS),
      revokedAt: null,
      expiresAt: ago(-25 * DAY_MS),
    },
    {
      id: "demo-token-rohan",
      userId: rohanId,
      name: "Rohan automation",
      tokenHash: "b".repeat(64),
      prefix: "pvl_demo_rohan",
      scopesJson: ["finance:read"],
      autoApply: false,
      createdAt: ago(10 * DAY_MS),
      lastUsedAt: ago(6 * DAY_MS),
      revokedAt: ago(4 * DAY_MS),
      expiresAt: ago(-60 * DAY_MS),
    },
    {
      id: "demo-token-ananya",
      userId: ananyaId,
      name: "Ananya notes",
      tokenHash: "c".repeat(64),
      prefix: "pvl_demo_ananya",
      scopesJson: ["tasks:read"],
      autoApply: true,
      createdAt: ago(4 * HOUR_MS),
      lastUsedAt: null,
      revokedAt: null,
      expiresAt: ago(-89 * DAY_MS),
    },
  ];
  systemDb.insert(schema.apiTokens).values(tokenRows).run();

  const outboxRows: Array<typeof schema.emailOutbox.$inferInsert> = [
    {
      id: "demo-mail-welcome-meera",
      toEmail: "meera.sharma@example.com",
      template: "welcome",
      variablesJson: "{}",
      userId: meeraId,
      status: "sent",
      attempts: 1,
      nextAttemptAt: now,
      lastError: null,
      providerMessageId: "demo-provider-1",
      createdAt: ago(26 * DAY_MS),
      sentAt: ago(26 * DAY_MS),
    },
    {
      id: "demo-mail-password-changed",
      toEmail: "meera.sharma@example.com",
      template: "password_changed",
      variablesJson: "{}",
      userId: meeraId,
      status: "sent",
      attempts: 1,
      nextAttemptAt: now,
      lastError: null,
      providerMessageId: "demo-provider-2",
      createdAt: ago(5 * DAY_MS),
      sentAt: ago(5 * DAY_MS),
    },
    {
      id: "demo-mail-verify-ananya",
      toEmail: "ananya.rao@example.com",
      template: "verify_email",
      variablesJson: "{}",
      userId: ananyaId,
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      lastError: null,
      providerMessageId: null,
      createdAt: ago(2 * HOUR_MS),
      sentAt: null,
    },
    {
      id: "demo-mail-reset-rohan",
      toEmail: "rohan.patel@example.com",
      template: "password_reset",
      variablesJson: "{}",
      userId: rohanId,
      status: "failed",
      attempts: 3,
      nextAttemptAt: ago(1 * HOUR_MS),
      lastError: "Email provider temporarily unavailable (503).",
      providerMessageId: null,
      createdAt: ago(2 * HOUR_MS),
      sentAt: null,
    },
    {
      id: "demo-mail-verify-kabir",
      toEmail: "kabir.singh@example.com",
      template: "verify_email",
      variablesJson: "{}",
      userId: kabirId,
      status: "dead",
      attempts: 5,
      nextAttemptAt: now,
      lastError: "Provider rejected the recipient address: mailbox unavailable.",
      providerMessageId: null,
      createdAt: ago(1 * DAY_MS),
      sentAt: null,
    },
  ];
  systemDb.insert(schema.emailOutbox).values(outboxRows).run();

  systemDb
    .insert(schema.authAttempts)
    .values([
      {
        key: "login:email:meera.sharma@example.com",
        count: 10,
        windowStart: ago(5 * 60_000),
      },
      { key: "login:ip:203.0.113.42", count: 30, windowStart: ago(8 * 60_000) },
      {
        key: "forgot:email:rohan.patel@example.com",
        count: 3,
        windowStart: ago(20 * 60_000),
      },
    ])
    .run();

  systemDb
    .insert(schema.adminAudit)
    .values([
      {
        id: "demo-audit-1",
        actorId: ownerId,
        action: "user.agent_daily_cap",
        targetType: "user",
        targetId: meeraId,
        detailJson: JSON.stringify({ dailyCap: 50 }),
        ipTrunc: "203.0.113.0/24",
        createdAt: ago(25 * 60_000),
      },
      {
        id: "demo-audit-2",
        actorId: ownerId,
        action: "user.agent_auto_apply",
        targetType: "user",
        targetId: rohanId,
        detailJson: JSON.stringify({ off: true }),
        ipTrunc: "203.0.113.0/24",
        createdAt: ago(60 * 60_000),
      },
      {
        id: "demo-audit-3",
        actorId: ownerId,
        action: "user.enable",
        targetType: "user",
        targetId: meeraId,
        detailJson: JSON.stringify({ maskedEmail: maskEmail("meera.sharma@example.com") }),
        ipTrunc: "203.0.113.0/24",
        createdAt: ago(2 * DAY_MS),
      },
      {
        id: "demo-audit-4",
        actorId: ownerId,
        action: "system.signup_policy.invite",
        targetType: "signup_policy",
        targetId: "allowlist",
        detailJson: JSON.stringify({
          email: "rohan.patel@example.com",
          added: true,
          allowlistCount: 2,
        }),
        ipTrunc: "203.0.113.0/24",
        createdAt: ago(1 * DAY_MS),
      },
      {
        id: "demo-audit-5",
        actorId: ownerId,
        action: "system.banner.set",
        targetType: "system",
        targetId: "maintenance_banner",
        detailJson: JSON.stringify({ present: true, length: 52 }),
        ipTrunc: "203.0.113.0/24",
        createdAt: ago(3 * HOUR_MS),
      },
      {
        id: "demo-audit-6",
        actorId: ownerId,
        action: "error.resolve",
        targetType: "app_error",
        targetId: "demo-error-save-task",
        detailJson: JSON.stringify({
          source: "server_action",
          previousStatus: "open",
          status: "resolved",
        }),
        ipTrunc: "203.0.113.0/24",
        createdAt: ago(3 * DAY_MS),
      },
      {
        id: "demo-audit-7",
        actorId: ownerId,
        action: "admin.reauth",
        targetType: "user",
        targetId: ownerId,
        detailJson: JSON.stringify({ method: "password" }),
        ipTrunc: "203.0.113.0/24",
        createdAt: ago(20 * 60_000),
      },
    ])
    .run();

  systemDb
    .insert(schema.systemSettings)
    .values([
      {
        key: "maintenance_banner",
        value: "Scheduled maintenance on Sunday 02:00–02:30 IST.",
        updatedAt: ago(3 * HOUR_MS),
      },
      {
        key: "admin.signup_policy",
        value: JSON.stringify({
          mode: "open",
          maxUsers: 25,
          allowedEmails: ["meera.sharma@example.com", "rohan.patel@example.com"],
        }),
        updatedAt: ago(1 * DAY_MS),
      },
    ])
    .run();

  const jobRunRows: Array<typeof schema.jobRunsSystem.$inferInsert> = [
    {
      id: "demo-job-backup",
      jobName: "nightly-backup",
      userId: null,
      startedAt: ago(6 * HOUR_MS),
      finishedAt: ago(6 * HOUR_MS - 2 * 60_000),
      status: "success",
      messageRedacted: "backup 2026-12-23/ (system 96 KB, 4 user db(s) 214 KB, total 310 KB)",
    },
    {
      id: "demo-job-email",
      jobName: "email-outbox",
      userId: null,
      startedAt: ago(10 * 60_000),
      finishedAt: ago(9 * 60_000),
      status: "success",
      messageRedacted: "sent 2 email(s), 0 failed",
    },
    {
      id: "demo-job-auth",
      jobName: "auth-purge",
      userId: null,
      startedAt: ago(4 * HOUR_MS),
      finishedAt: ago(4 * HOUR_MS - 30_000),
      status: "success",
      messageRedacted: "purged 3 token(s), 5 attempt(s)",
    },
    {
      id: "demo-job-retention",
      jobName: "admin-retention",
      userId: null,
      startedAt: ago(5 * HOUR_MS),
      finishedAt: ago(5 * HOUR_MS - 20_000),
      status: "skipped",
      messageRedacted: "purged 2 login event(s), 0 presence row(s), 11 activity event(s)",
    },
    {
      id: "demo-job-calendar",
      jobName: "calendar-sync",
      userId: null,
      startedAt: ago(1 * HOUR_MS),
      finishedAt: ago(1 * HOUR_MS),
      status: "error",
      messageRedacted: "Google Calendar is not connected.",
    },
    {
      id: "demo-job-mf",
      jobName: "mf-nav-refresh",
      userId: null,
      startedAt: ago(7 * HOUR_MS),
      finishedAt: ago(7 * HOUR_MS),
      status: "skipped",
      messageRedacted: "skipped: NAV refresh is off",
    },
  ];
  systemDb.insert(schema.jobRunsSystem).values(jobRunRows).run();

  // Backup folders for the system page.
  const backupDates = [istDate(now), istDate(ago(DAY_MS)), istDate(ago(2 * DAY_MS))];
  for (const [index, date] of backupDates.entries()) {
    const folder = path.join(backupsDir, date);
    fs.mkdirSync(path.join(folder, "users"), { recursive: true });
    fs.writeFileSync(path.join(folder, "system.db"), Buffer.alloc(96_000 - index * 4000, 1));
    for (const [userIndex, id] of [meeraId, rohanId, ananyaId, devId].entries()) {
      fs.writeFileSync(
        path.join(folder, "users", `${id}.db`),
        Buffer.alloc(60_000 - userIndex * 8000 - index * 2000, 2),
      );
    }
  }

  console.log("Admin demo data seeded:", {
    database: dbPath,
    systemDatabase: systemPath,
    usersDir,
    backupsDir,
    users: userRows.length,
    activityEvents: activityEvents.length,
    loginEvents: loginRows.length,
    agentRuns: runRows.length,
    errors: errorRows.length,
  });
}

main().catch((error) => {
  console.error("Admin demo seed failed:", error);
  process.exitCode = 1;
});
