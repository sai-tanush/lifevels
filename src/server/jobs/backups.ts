import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import Database from "better-sqlite3";
import { headers } from "next/headers";
import { formatInTimeZone } from "@/lib/dates";
import { isAdminDemoUserId } from "@/lib/admin-demo";
import { appDatabasePath } from "@/server/system/paths";
import { systemDb, systemSqlite } from "@/server/system/client";
import { users as systemUsers } from "@/server/system/schema";
import { findUserById } from "@/server/system/users";

export const BACKUP_KEEP = 30;
export const BACKUP_FILE_RE = /^planner-\d{4}-\d{2}-\d{2}\.db$/;
export const BACKUP_FOLDER_RE = /^\d{4}-\d{2}-\d{2}$/;
const BACKUP_TIMEZONE = "Asia/Kolkata";

export type BackupInfo = {
  /** Legacy download name (planner-YYYY-MM-DD.db) for the owner's copy. */
  filename: string;
  /** Size of the owner's database copy (kept for API compatibility). */
  size: number;
  modifiedAt: string;
  date: string;
  folder: string;
  systemSize: number;
  usersSize: number;
  totalSize: number;
  userCount: number;
};

export type BackupUserFile = {
  id: string;
  filename: string;
  size: number;
};

export type BackupResult = {
  filename: string;
  path: string;
  size: number;
  pruned: string[];
  date: string;
  folder: string;
  systemPath: string;
  systemSize: number;
  users: BackupUserFile[];
  usersSize: number;
  totalSize: number;
};

type SystemUserRow = {
  id: string;
  dbPath: string;
  role: string;
};

function resolvePath(raw: string): string {
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

function listSystemUsers(): SystemUserRow[] {
  try {
    return systemDb
      .select({ id: systemUsers.id, dbPath: systemUsers.dbPath, role: systemUsers.role })
      .from(systemUsers)
      .all()
      .filter((user) => !isAdminDemoUserId(user.id));
  } catch {
    return [];
  }
}

export function getBackupsDir(): string {
  const configured = process.env.BACKUP_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  const raw = process.env.DATABASE_PATH?.trim() || "./data/planner.db";
  const dbPath = path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
  return path.join(path.dirname(dbPath), "backups");
}

async function backupProxy(
  sqlite: Database.Database,
  destination: string,
  tempDirectory: string,
): Promise<void> {
  const temp = path.join(
    tempDirectory,
    `.backup-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`,
  );
  try {
    await sqlite.backup(temp);
    await fsp.rename(temp, destination);
  } catch (error) {
    await fsp.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function backupSqliteFile(sourcePath: string, destination: string): Promise<void> {
  const source = new Database(sourcePath, { fileMustExist: true });
  try {
    source.pragma("busy_timeout = 5000");
    await backupProxy(source, destination, path.dirname(destination));
  } finally {
    try {
      source.close();
    } catch {
      // already closed
    }
  }
}

function ownerBackupCandidates(folder: string, preferredOwnerId?: string | null): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    candidates.push(path.join(folder, "users", `${id}.db`));
  };

  const owner = listSystemUsers().find((user) => user.role === "owner");
  if (owner) add(owner.id);
  if (preferredOwnerId) add(preferredOwnerId);
  // Legacy fallback used when no owner account exists yet (or unit tests).
  candidates.push(path.join(folder, "users", "owner.db"));
  return candidates;
}

function findOwnerBackup(folder: string, preferredOwnerId?: string | null): string | null {
  for (const candidate of ownerBackupCandidates(folder, preferredOwnerId)) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function statOrNull(filePath: string): Promise<fs.Stats | null> {
  try {
    return await fsp.stat(filePath);
  } catch {
    return null;
  }
}

async function listDatedFolders(dir: string): Promise<string[]> {
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return names
    .filter((name) => BACKUP_FOLDER_RE.test(name))
    .filter((name) => {
      try {
        return fs.statSync(path.join(dir, name)).isDirectory();
      } catch {
        return false;
      }
    })
    .sort()
    .reverse();
}

export async function listBackups(limit?: number): Promise<BackupInfo[]> {
  const dir = getBackupsDir();
  const folders = await listDatedFolders(dir);
  const sliced = limit && limit > 0 ? folders.slice(0, limit) : folders;
  const infos: BackupInfo[] = [];
  for (const date of sliced) {
    const folder = path.join(dir, date);
    const folderStat = await statOrNull(folder);
    if (!folderStat) continue;
    const systemStat = await statOrNull(path.join(folder, "system.db"));
    const systemSize = systemStat?.size ?? 0;

    let usersSize = 0;
    let userCount = 0;
    try {
      const files = await fsp.readdir(path.join(folder, "users"));
      for (const name of files) {
        if (!name.endsWith(".db")) continue;
        const stat = await statOrNull(path.join(folder, "users", name));
        if (!stat) continue;
        usersSize += stat.size;
        userCount += 1;
      }
    } catch {
      // no users folder in this backup
    }

    const ownerFile = findOwnerBackup(folder);
    const ownerStat = ownerFile ? await statOrNull(ownerFile) : null;
    const totalSize = systemSize + usersSize;
    infos.push({
      filename: `planner-${date}.db`,
      size: ownerStat?.size ?? totalSize,
      modifiedAt: (ownerStat ?? folderStat).mtime.toISOString(),
      date,
      folder: date,
      systemSize,
      usersSize,
      totalSize,
      userCount,
    });
  }
  return infos;
}

export async function pruneBackups(keep = BACKUP_KEEP): Promise<string[]> {
  const dir = getBackupsDir();
  const folders = await listDatedFolders(dir);
  const stale = folders.slice(keep);
  const removed: string[] = [];
  for (const folder of stale) {
    try {
      await fsp.rm(path.join(dir, folder), { recursive: true, force: true });
      removed.push(folder);
    } catch {
      // ignore races
    }
  }
  return removed;
}

export async function runBackup(now: Date = new Date()): Promise<BackupResult> {
  const dir = getBackupsDir();
  const date = formatInTimeZone(now, BACKUP_TIMEZONE);
  const folder = path.join(dir, date);
  const usersFolder = path.join(folder, "users");
  await fsp.mkdir(usersFolder, { recursive: true });

  const systemPath = path.join(folder, "system.db");
  await backupProxy(systemSqlite, systemPath, folder);
  const systemStat = await fsp.stat(systemPath);

  const userRows = listSystemUsers();
  const users: Array<BackupUserFile & { path: string; role: string }> = [];

  for (const user of userRows) {
    const sourcePath = resolvePath(user.dbPath);
    if (!fs.existsSync(sourcePath)) continue;
    const destination = path.join(usersFolder, `${user.id}.db`);
    await backupSqliteFile(sourcePath, destination);
    const stat = await fsp.stat(destination);
    users.push({
      id: user.id,
      filename: path.join("users", `${user.id}.db`),
      size: stat.size,
      path: destination,
      role: user.role,
    });
  }

  // No accounts yet (or legacy single-user): still back up the owner database.
  if (userRows.length === 0) {
    const legacyPath = appDatabasePath();
    if (fs.existsSync(legacyPath)) {
      const destination = path.join(usersFolder, "owner.db");
      await backupSqliteFile(legacyPath, destination);
      const stat = await fsp.stat(destination);
      users.push({
        id: "owner",
        filename: path.join("users", "owner.db"),
        size: stat.size,
        path: destination,
        role: "owner",
      });
    }
  }

  const usersSize = users.reduce((sum, user) => sum + user.size, 0);
  const totalSize = systemStat.size + usersSize;
  const ownerEntry = users.find((user) => user.role === "owner") ?? users[0];
  const pruned = await pruneBackups();

  return {
    filename: `planner-${date}.db`,
    path: ownerEntry?.path ?? systemPath,
    size: ownerEntry?.size ?? systemStat.size,
    pruned,
    date,
    folder,
    systemPath,
    systemSize: systemStat.size,
    users: users.map(({ id, filename, size }) => ({ id, filename, size })),
    usersSize,
    totalSize,
  };
}

type RequestContext = { inRequest: boolean; userId: string | null; sessionVersion: string | null };

/**
 * The download route calls this synchronously without passing the request.
 * Next's production headers() promise also exposes the header getters directly;
 * outside a request (scripts/tests) it throws. Dev (or any request where the
 * header cannot be read reliably) fails closed.
 */
function currentRequestContext(): RequestContext {
  try {
    const headerList = headers() as unknown as {
      get?: (name: string) => string | null;
    };
    if (typeof headerList?.get !== "function") {
      return { inRequest: true, userId: null, sessionVersion: null };
    }
    const value = headerList.get("x-lifevels-user");
    const version = headerList.get("x-lifevels-sv");
    return {
      inRequest: true,
      userId: value?.trim() || null,
      sessionVersion: version?.trim() || null,
    };
  } catch {
    return { inRequest: false, userId: null, sessionVersion: null };
  }
}

export function resolveBackupPath(filename: string): string | null {
  if (!BACKUP_FILE_RE.test(filename)) return null;
  const date = filename.slice("planner-".length, -".db".length);

  const request = currentRequestContext();
  if (request.inRequest) {
    if (!request.userId) return null;
    const user = findUserById(request.userId);
    if (!user || user.status !== "active" || user.role !== "owner") return null;
    const sessionVersion = request.sessionVersion ? Number(request.sessionVersion) : 0;
    if (!Number.isSafeInteger(sessionVersion) || sessionVersion < 0) return null;
    if (sessionVersion !== user.sessionVersion) return null;
  }

  const folder = path.join(getBackupsDir(), date);
  if (!fs.existsSync(folder)) return null;
  return findOwnerBackup(folder, request.userId);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
