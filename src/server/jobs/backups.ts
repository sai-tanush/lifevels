import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { getUserDb } from "@/server/db/context";
import { formatInTimeZone } from "@/lib/dates";

export const BACKUP_KEEP = 30;
export const BACKUP_FILE_RE = /^planner-\d{4}-\d{2}-\d{2}\.db$/;

export type BackupInfo = {
  filename: string;
  size: number;
  modifiedAt: string;
  date: string;
};

export function getBackupsDir(): string {
  const configured = process.env.BACKUP_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  const raw = process.env.DATABASE_PATH?.trim() || "./data/planner.db";
  const dbPath = path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
  return path.join(path.dirname(dbPath), "backups");
}

export async function listBackups(limit?: number): Promise<BackupInfo[]> {
  const dir = getBackupsDir();
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const files = names.filter((name) => BACKUP_FILE_RE.test(name)).sort().reverse();
  const sliced = limit && limit > 0 ? files.slice(0, limit) : files;
  const infos: BackupInfo[] = [];
  for (const filename of sliced) {
    try {
      const stat = await fsp.stat(path.join(dir, filename));
      infos.push({
        filename,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        date: filename.slice("planner-".length, -".db".length),
      });
    } catch {
      // file removed between readdir and stat
    }
  }
  return infos;
}

export async function pruneBackups(keep = BACKUP_KEEP): Promise<string[]> {
  const dir = getBackupsDir();
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const files = names.filter((name) => BACKUP_FILE_RE.test(name)).sort().reverse();
  const stale = files.slice(keep);
  const removed: string[] = [];
  for (const filename of stale) {
    try {
      await fsp.unlink(path.join(dir, filename));
      removed.push(filename);
    } catch {
      // ignore races
    }
  }
  return removed;
}

export async function runBackup(
  now: Date = new Date(),
): Promise<{ filename: string; path: string; size: number; pruned: string[] }> {
  const sqlite = (await getUserDb()).sqlite;
  const dir = getBackupsDir();
  await fsp.mkdir(dir, { recursive: true });
  const date = formatInTimeZone(now, "Asia/Kolkata");
  const filename = `planner-${date}.db`;
  const destination = path.join(dir, filename);
  const temp = path.join(dir, `.planner-backup-${process.pid}-${Date.now()}.tmp`);

  try {
    await sqlite.backup(temp);
    await fsp.rename(temp, destination);
  } catch (error) {
    await fsp.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }

  const stat = await fsp.stat(destination);
  const pruned = await pruneBackups();
  return { filename, path: destination, size: stat.size, pruned };
}

export function resolveBackupPath(filename: string): string | null {
  if (!BACKUP_FILE_RE.test(filename)) return null;
  const filePath = path.join(getBackupsDir(), filename);
  if (!fs.existsSync(filePath)) return null;
  return filePath;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
