import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { systemDatabasePath } from "./paths";
import * as schema from "./schema";

export type SystemDatabase = BetterSQLite3Database<typeof schema>;

function createSystemSqlite(dbPath: string): Database.Database {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");
  return sqlite;
}

type GlobalWithSystemDb = typeof globalThis & {
  __planvellSystemSqlite?: Database.Database;
  __planvellSystemDb?: SystemDatabase;
  __planvellSystemPath?: string;
};

const globalForSystem = globalThis as GlobalWithSystemDb;
const resolvedPath = systemDatabasePath();

let sqlite = globalForSystem.__planvellSystemSqlite;
let db = globalForSystem.__planvellSystemDb;

if (!sqlite || !db || globalForSystem.__planvellSystemPath !== resolvedPath) {
  if (sqlite && globalForSystem.__planvellSystemPath !== resolvedPath) {
    try {
      sqlite.close();
    } catch {
      // already closed
    }
  }
  sqlite = createSystemSqlite(resolvedPath);
  db = drizzle(sqlite, { schema });
}

const systemSqlite: Database.Database = sqlite;
const systemDb: SystemDatabase = db;

// Reuse one connection across HMR reloads in development.
if (process.env.NODE_ENV !== "production") {
  globalForSystem.__planvellSystemSqlite = systemSqlite;
  globalForSystem.__planvellSystemDb = systemDb;
  globalForSystem.__planvellSystemPath = resolvedPath;
}

export { systemDb, systemSqlite };
