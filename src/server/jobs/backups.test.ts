import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const headerState = vi.hoisted(() => ({ headers: null as Headers | null }));
vi.mock("next/headers", () => ({
  headers: vi.fn(() => {
    if (!headerState.headers) throw new Error("headers() called outside a request");
    return headerState.headers;
  }),
}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-backups-test-"));
const dbPath = path.join(tmpDir, "planner.db");
const systemPath = path.join(tmpDir, "planner.system.db");
const usersDir = path.join(tmpDir, "planner-users");
const backupDir = path.join(tmpDir, "backups");
process.env.DATABASE_PATH = dbPath;
process.env.SYSTEM_DATABASE_PATH = systemPath;
process.env.USERS_DIR = usersDir;
process.env.BACKUP_DIR = backupDir;

type ContextModule = typeof import("@/server/db/context");
type BackupsModule = typeof import("./backups");
type SystemClientModule = typeof import("@/server/system/client");
type SystemSchemaModule = typeof import("@/server/system/schema");
type LegacyClientModule = typeof import("@/server/db/client");

let context: ContextModule;
let backups: BackupsModule;
let systemClient: SystemClientModule;
let systemSchema: SystemSchemaModule;
let legacyClient: LegacyClientModule;

function markerIn(sqlitePath: string, marker: string): boolean {
  const db = new Database(sqlitePath, { readonly: true });
  try {
    const row = db.prepare("select count(*) as c from wins where text = ?").get(marker) as {
      c: number;
    };
    return row.c === 1;
  } finally {
    db.close();
  }
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  (await import("@/server/db/migrate")).runMigrations();
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  legacyClient = await import("@/server/db/client");
  context = await import("@/server/db/context");
  backups = await import("./backups");

  systemClient.systemDb
    .insert(systemSchema.users)
    .values([
      {
        id: "owner-1",
        email: "owner@example.com",
        dbPath,
        role: "owner",
        status: "active",
      },
      {
        id: "member-1",
        email: "member@example.com",
        dbPath: path.join(usersDir, "member-1.db"),
        role: "member",
        status: "active",
      },
    ])
    .run();

  const ownerDb = context.openUserDb("owner-1");
  const memberDb = context.openUserDb("member-1");
  ownerDb.sqlite
    .prepare("insert into wins (id, date, text) values (?, ?, ?)")
    .run("owner-win", "2026-12-21", "owner-marker");
  memberDb.sqlite
    .prepare("insert into wins (id, date, text) values (?, ?, ?)")
    .run("member-win", "2026-12-21", "member-marker");
});

afterAll(() => {
  context.closeAllUserDbs();
  try {
    legacyClient.sqlite.close();
  } catch {
    // already closed
  }
  try {
    systemClient.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  headerState.headers = null;
});

describe("multi-user backups", () => {
  it("writes system and every user database, prunes to 30 dated folders and reports sizes", async () => {
    fs.mkdirSync(backupDir, { recursive: true });
    for (let day = 1; day <= 30; day += 1) {
      const date = `2026-01-${String(day).padStart(2, "0")}`;
      fs.mkdirSync(path.join(backupDir, date, "users"), { recursive: true });
      fs.writeFileSync(path.join(backupDir, date, "system.db"), "");
    }

    const result = await backups.runBackup(new Date("2026-12-21T10:00:00Z"));
    expect(result.date).toBe("2026-12-21");
    expect(result.filename).toBe("planner-2026-12-21.db");
    expect(result.folder).toBe(path.join(backupDir, "2026-12-21"));

    const systemBackup = path.join(result.folder, "system.db");
    const ownerBackup = path.join(result.folder, "users", "owner-1.db");
    const memberBackup = path.join(result.folder, "users", "member-1.db");
    expect(fs.existsSync(systemBackup)).toBe(true);
    expect(fs.existsSync(ownerBackup)).toBe(true);
    expect(fs.existsSync(memberBackup)).toBe(true);

    expect(result.systemSize).toBe(fs.statSync(systemBackup).size);
    expect(result.users.map((user) => user.id).sort()).toEqual(["member-1", "owner-1"]);
    expect(result.users.every((user) => user.size > 0)).toBe(true);
    expect(result.totalSize).toBe(result.systemSize + result.usersSize);
    expect(result.size).toBe(fs.statSync(ownerBackup).size);
    expect(result.path).toBe(ownerBackup);
    expect(result.pruned).toContain("2026-01-01");

    expect(markerIn(ownerBackup, "owner-marker")).toBe(true);
    expect(markerIn(memberBackup, "member-marker")).toBe(true);

    const systemDbBackup = new Database(systemBackup, { readonly: true });
    try {
      const count = (
        systemDbBackup.prepare("select count(*) as c from users").get() as { c: number }
      ).c;
      expect(count).toBe(2);
    } finally {
      systemDbBackup.close();
    }

    expect(fs.existsSync(path.join(backupDir, "2026-01-01"))).toBe(false);
    expect(fs.existsSync(path.join(backupDir, "2026-01-02"))).toBe(true);
    const folders = fs
      .readdirSync(backupDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(folders).toHaveLength(30);
    expect(folders).toContain("2026-12-21");

    const listed = await backups.listBackups();
    expect(listed[0]).toMatchObject({
      filename: "planner-2026-12-21.db",
      date: "2026-12-21",
      folder: "2026-12-21",
      size: result.size,
      systemSize: result.systemSize,
      usersSize: result.usersSize,
      totalSize: result.totalSize,
      userCount: 2,
    });
    expect(backups.resolveBackupPath(result.filename)).toBe(ownerBackup);
    expect(backups.resolveBackupPath("planner-2026-01-01.db")).toBeNull();
  });

  it("serves downloads only to an active owner with the current session version", () => {
    const ownerBackup = path.join(backupDir, "2026-12-21", "users", "owner-1.db");
    fs.mkdirSync(path.dirname(ownerBackup), { recursive: true });
    if (!fs.existsSync(ownerBackup)) fs.writeFileSync(ownerBackup, "owner-backup");

    headerState.headers = new Headers({ "x-lifevels-user": "owner-1", "x-lifevels-sv": "0" });
    expect(backups.resolveBackupPath("planner-2026-12-21.db")).toBe(ownerBackup);

    headerState.headers = new Headers({ "x-lifevels-user": "member-1", "x-lifevels-sv": "0" });
    expect(backups.resolveBackupPath("planner-2026-12-21.db")).toBeNull();

    headerState.headers = new Headers({ "x-lifevels-user": "owner-1", "x-lifevels-sv": "1" });
    expect(backups.resolveBackupPath("planner-2026-12-21.db")).toBeNull();

    headerState.headers = new Headers({ "x-lifevels-user": "owner-1", "x-lifevels-sv": "nope" });
    expect(backups.resolveBackupPath("planner-2026-12-21.db")).toBeNull();

    headerState.headers = new Headers({ "x-lifevels-sv": "0" });
    expect(backups.resolveBackupPath("planner-2026-12-21.db")).toBeNull();

    systemClient.systemDb
      .update(systemSchema.users)
      .set({ status: "disabled" })
      .where(eq(systemSchema.users.id, "owner-1"))
      .run();
    headerState.headers = new Headers({ "x-lifevels-user": "owner-1", "x-lifevels-sv": "0" });
    expect(backups.resolveBackupPath("planner-2026-12-21.db")).toBeNull();
  });
});
