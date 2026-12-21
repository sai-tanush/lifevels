import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type AppDatabase = BetterSQLite3Database<typeof schema>;

const DEFAULT_DB_PATH = "./data/planner.db";

function resolveDbPath(): string {
  const raw = process.env.DATABASE_PATH?.trim() || DEFAULT_DB_PATH;
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

export function createSqlite(dbPath: string): Database.Database {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");
  return sqlite;
}

type GlobalWithDb = typeof globalThis & {
  __yearPlannerSqlite?: Database.Database;
  __yearPlannerDb?: AppDatabase;
};

const globalForDb = globalThis as GlobalWithDb;

const sqlite = globalForDb.__yearPlannerSqlite ?? createSqlite(resolveDbPath());
const db = globalForDb.__yearPlannerDb ?? drizzle(sqlite, { schema });

// Reuse one connection across HMR reloads in development.
if (process.env.NODE_ENV !== "production") {
  globalForDb.__yearPlannerSqlite = sqlite;
  globalForDb.__yearPlannerDb = db;
}

export { db, sqlite };
