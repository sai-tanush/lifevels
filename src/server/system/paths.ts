import path from "node:path";

const DEFAULT_DATABASE_PATH = "./data/planner.db";

function resolveFromCwd(raw: string): string {
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

function withoutDatabaseExtension(dbPath: string): string {
  return dbPath.replace(/\.db$/i, "");
}

/** Absolute path of the legacy/owner database (`DATABASE_PATH`). */
export function appDatabasePath(): string {
  return resolveFromCwd(process.env.DATABASE_PATH?.trim() || DEFAULT_DATABASE_PATH);
}

/** Absolute path of the shared system database. */
export function systemDatabasePath(): string {
  const raw = process.env.SYSTEM_DATABASE_PATH?.trim();
  if (raw) return resolveFromCwd(raw);
  return `${withoutDatabaseExtension(appDatabasePath())}.system.db`;
}

/** Absolute path of the directory that holds per-user database files. */
export function usersDirPath(): string {
  const raw = process.env.USERS_DIR?.trim();
  if (raw) return resolveFromCwd(raw);
  return `${withoutDatabaseExtension(appDatabasePath())}-users`;
}

/** Absolute path of a member's database file. */
export function memberDatabasePath(userId: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) {
    throw new Error("Invalid user id for a database path.");
  }
  return path.join(usersDirPath(), `${userId}.db`);
}
