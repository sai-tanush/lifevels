import fs from "node:fs";
import path from "node:path";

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

/**
 * Size of one user's SQLite file in bytes, or null when the file hasn't been
 * created yet. Only stats the path (never opens the database) and caches the
 * answer for 60 seconds.
 */
export function getUserDbSize(dbPath: string | null | undefined, now: number = Date.now()): number | null {
  const raw = dbPath?.trim();
  if (!raw) return null;
  const resolved = resolveDbFilePath(raw);
  const cached = sizeCache.get(resolved);
  if (cached && cached.expiresAt > now) return cached.size;
  let size: number | null = null;
  try {
    const stat = fs.statSync(resolved);
    size = stat.isFile() ? stat.size : null;
  } catch {
    size = null;
  }
  sizeCache.set(resolved, { size, expiresAt: now + DB_SIZE_CACHE_TTL_MS });
  return size;
}

/** Clears the cached sizes (tests). */
export function resetDbSizeCache(): void {
  sizeCache.clear();
}

export function formatDbSize(bytes: number | null): string {
  if (bytes === null) return "Not created yet";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unitIndex]}`;
}
