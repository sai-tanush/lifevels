import fs from "node:fs";
import path from "node:path";
import { formatBytes } from "@/lib/format-bytes";

export const DB_SIZE_CACHE_TTL_MS = 60_000;

type SizeCacheEntry = { size: number | null; expiresAt: number };

type GlobalWithSizeCache = typeof globalThis & {
  __lifevelsAdminDbSizeCache?: Map<string, SizeCacheEntry>;
};

const globalForSize = globalThis as GlobalWithSizeCache;
const sizeCache = globalForSize.__lifevelsAdminDbSizeCache ?? new Map<string, SizeCacheEntry>();
globalForSize.__lifevelsAdminDbSizeCache = sizeCache;

function resolveDbFilePath(dbPath: string): string {
  return path.isAbsolute(dbPath) ? dbPath : path.resolve(process.cwd(), dbPath);
}

function fileBytes(filePath: string): number {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

/**
 * Size of one SQLite database file on disk, including its WAL journal (which
 * holds committed pages until a checkpoint). Never opens the database.
 */
export function statDbFile(dbPath: string): { size: number; exists: boolean } {
  const resolved = resolveDbFilePath(dbPath);
  let exists = false;
  try {
    const stat = fs.statSync(resolved);
    exists = stat.isFile();
  } catch {
    exists = false;
  }
  if (!exists) return { size: 0, exists: false };
  return { size: fileBytes(resolved) + fileBytes(`${resolved}-wal`), exists: true };
}

/**
 * Size of one user's SQLite file in bytes (plus its -wal file), or null when
 * the file hasn't been created yet. Only stats the path (never opens the
 * database) and caches the answer for 60 seconds.
 */
export function getUserDbSize(dbPath: string | null | undefined, now: number = Date.now()): number | null {
  const raw = dbPath?.trim();
  if (!raw) return null;
  const resolved = resolveDbFilePath(raw);
  const cached = sizeCache.get(resolved);
  if (cached && cached.expiresAt > now) return cached.size;
  const stat = statDbFile(resolved);
  const size = stat.exists ? stat.size : null;
  sizeCache.set(resolved, { size, expiresAt: now + DB_SIZE_CACHE_TTL_MS });
  return size;
}

/** Clears the cached sizes (tests). */
export function resetDbSizeCache(): void {
  sizeCache.clear();
}

export function formatDbSize(bytes: number | null): string {
  if (bytes === null) return "Not created yet";
  return formatBytes(bytes);
}
