import fs from "node:fs";
import path from "node:path";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import { systemDatabasePath } from "@/server/system/paths";
import { users } from "@/server/system/schema";

export const STORAGE_TOP_LIMIT = 10;

export type UserStorageRow = {
  id: string;
  maskedEmail: string;
  role: string;
  size: number;
  exists: boolean;
};

export type StorageOverview = {
  system: { size: number; exists: boolean };
  usersTotal: number;
  totalBytes: number;
  userCount: number;
  topUsers: UserStorageRow[];
};

function resolveDbPath(raw: string): string {
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

function fileSize(filePath: string): { size: number; exists: boolean } {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { size: 0, exists: false };
    return { size: stat.size, exists: true };
  } catch {
    return { size: 0, exists: false };
  }
}

/** File sizes for the system database and each user database; metadata only. */
export function getStorageOverview(): StorageOverview {
  const system = fileSize(systemDatabasePath());
  const rows = systemDb
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      dbPath: users.dbPath,
    })
    .from(users)
    .all();

  const userRows: UserStorageRow[] = rows
    .map((row) => {
      const stat = fileSize(resolveDbPath(row.dbPath));
      return {
        id: row.id,
        maskedEmail: maskEmail(row.email),
        role: row.role,
        size: stat.size,
        exists: stat.exists,
      };
    })
    .sort((left, right) => right.size - left.size || left.maskedEmail.localeCompare(right.maskedEmail));

  const usersTotal = userRows.reduce((sum, row) => sum + row.size, 0);
  return {
    system,
    usersTotal,
    totalBytes: system.size + usersTotal,
    userCount: userRows.length,
    topUsers: userRows.slice(0, STORAGE_TOP_LIMIT),
  };
}
