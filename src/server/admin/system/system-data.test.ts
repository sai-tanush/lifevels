import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-system-data-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.BACKUP_DIR = path.join(tmpDir, "backups");

type StorageModule = typeof import("./storage");
type BackupsModule = typeof import("./backups");
type RuntimeModule = typeof import("./runtime");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let storage: StorageModule;
let backups: BackupsModule;
let runtime: RuntimeModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  storage = await import("./storage");
  backups = await import("./backups");
  runtime = await import("./runtime");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  client.systemDb.delete(schema.users).run();
  client.systemDb.delete(schema.jobRunsSystem).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("getStorageOverview", () => {
  it("sizes the system DB and user DB files, totals them and returns the top 10 users", () => {
    const usersDir = path.join(tmpDir, "storage-users");
    fs.mkdirSync(usersDir, { recursive: true });
    let expectedUsersTotal = 0;
    for (let index = 0; index < 12; index += 1) {
      const size = (index + 1) * 100;
      const walSize = index === 11 ? 250 : 0;
      expectedUsersTotal += size + walSize;
      const dbPath = path.join(usersDir, `user-${index}.db`);
      fs.writeFileSync(dbPath, Buffer.alloc(size));
      if (walSize > 0) {
        fs.writeFileSync(`${dbPath}-wal`, Buffer.alloc(walSize));
        fs.writeFileSync(`${dbPath}-shm`, Buffer.alloc(4096));
      }
      client.systemDb
        .insert(schema.users)
        .values({
          id: `storage-user-${index}`,
          email: `person${index}@example.com`,
          dbPath,
          role: "member",
          status: "active",
        })
        .run();
    }

    const overview = storage.getStorageOverview();
    const systemPath = path.join(tmpDir, "planner.system.db");
    const systemWal = `${systemPath}-wal`;
    const expectedSystemSize =
      fs.statSync(systemPath).size +
      (fs.existsSync(systemWal) ? fs.statSync(systemWal).size : 0);
    expect(overview.system).toEqual({ size: expectedSystemSize, exists: true });
    expect(overview.usersTotal).toBe(expectedUsersTotal);
    expect(overview.totalBytes).toBe(expectedSystemSize + expectedUsersTotal);
    expect(overview.userCount).toBe(12);
    expect(overview.topUsers).toHaveLength(storage.STORAGE_TOP_LIMIT);
    expect(overview.topUsers.map((row) => row.size)).toEqual([
      1450, 1100, 1000, 900, 800, 700, 600, 500, 400, 300,
    ]);
    expect(overview.topUsers[0]).toMatchObject({
      id: "storage-user-11",
      maskedEmail: "p***@example.com",
      role: "member",
      exists: true,
    });
    const serialized = JSON.stringify(overview);
    expect(serialized).not.toContain("person11@example.com");
  });

  it("handles user rows whose database file is missing", () => {
    client.systemDb
      .insert(schema.users)
      .values({
        id: "missing-db-user",
        email: "missing@example.com",
        dbPath: path.join(tmpDir, "does-not-exist.db"),
        role: "member",
        status: "active",
      })
      .run();
    const overview = storage.getStorageOverview();
    expect(overview.userCount).toBe(1);
    expect(overview.usersTotal).toBe(0);
    expect(overview.topUsers[0]).toMatchObject({ size: 0, exists: false });
  });
});

describe("getBackupOverview", () => {
  it("reports the last backup job run, newest backup folder and free disk space", async () => {
    const backupDir = process.env.BACKUP_DIR!;
    fs.rmSync(backupDir, { recursive: true, force: true });
    fs.mkdirSync(path.join(backupDir, "2026-12-22", "users"), { recursive: true });
    fs.writeFileSync(path.join(backupDir, "2026-12-22", "system.db"), Buffer.alloc(500));
    fs.writeFileSync(path.join(backupDir, "2026-12-22", "users", "one.db"), Buffer.alloc(700));
    fs.mkdirSync(path.join(backupDir, "2026-12-23", "users"), { recursive: true });
    fs.writeFileSync(path.join(backupDir, "2026-12-23", "system.db"), Buffer.alloc(600));
    fs.writeFileSync(path.join(backupDir, "2026-12-23", "users", "one.db"), Buffer.alloc(800));
    fs.writeFileSync(path.join(backupDir, "2026-12-23", "users", "two.db"), Buffer.alloc(900));

    client.systemDb
      .insert(schema.jobRunsSystem)
      .values({
        id: "backup-run-1",
        jobName: "nightly-backup",
        startedAt: new Date("2026-12-23T02:30:00Z"),
        finishedAt: new Date("2026-12-23T02:31:00Z"),
        status: "success",
        messageRedacted: "backup 2026-12-23/ total 2.3 KB",
      })
      .run();

    const overview = await backups.getBackupOverview();
    expect(overview.lastRun).toMatchObject({
      status: "success",
      message: "backup 2026-12-23/ total 2.3 KB",
    });
    expect(overview.lastRun?.finishedAt).toBeInstanceOf(Date);
    expect(overview.lastBackup).toMatchObject({
      date: "2026-12-23",
      folder: "2026-12-23",
      systemSize: 600,
      usersSize: 1700,
      totalSize: 2300,
      userCount: 2,
    });
    expect(overview.recentBackups.map((backup) => backup.date)).toEqual([
      "2026-12-23",
      "2026-12-22",
    ]);
    expect(overview.disk).not.toBeNull();
    expect(overview.disk!.totalBytes).toBeGreaterThan(0);
    expect(overview.disk!.freeBytes).toBeGreaterThanOrEqual(0);
  });

  it("returns null job/backup values cleanly when nothing has run yet", async () => {
    fs.rmSync(process.env.BACKUP_DIR!, { recursive: true, force: true });
    const overview = await backups.getBackupOverview();
    expect(overview.lastRun).toBeNull();
    expect(overview.lastBackup).toBeNull();
    expect(overview.recentBackups).toEqual([]);
  });
});

describe("runtime and env check summary", () => {
  it("reports version, Node, uptime and redacted env checks", () => {
    const overview = runtime.getRuntimeOverview();
    expect(overview.appVersion).not.toBe("");
    expect(overview.nodeVersion).toMatch(/^v\d+/);
    expect(overview.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(overview.env.errors).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(overview.env.issues)).toBe(true);
  });

  it("never includes environment values in sanitized issue messages", () => {
    const summary = runtime.getEnvCheckSummary({
      NODE_ENV: "production",
      SESSION_SECRET: "short-secret-value-xyz",
      SIGNUP_MODE: "weird-mode-secret",
      OWNER_EMAIL: "private-person@no-dot",
      ALLOWED_EMAILS: "invalid-address-secret",
      APP_URL: "ftp://secret-host.example.com/path",
      MAX_USERS: "not-a-number",
    });
    expect(summary.ok).toBe(false);
    expect(summary.errors).toBeGreaterThan(0);
    const serialized = JSON.stringify(summary);
    for (const secret of [
      "short-secret-value-xyz",
      "weird-mode-secret",
      "private-person@no-dot",
      "invalid-address-secret",
      "secret-host.example.com",
      "not-a-number",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(summary.issues.some((issue) => issue.message.includes("(got [value])"))).toBe(true);
    expect(summary.issues.some((issue) => issue.message.includes("[value]"))).toBe(true);
    expect(runtime.sanitizeEnvIssueMessage("See https://secret.example.com/x for a@b.com"))
      .not.toContain("secret.example.com");
  });
});
