import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db as legacyDb, type AppDatabase } from "./client";

/** Applies all pending migrations from ./drizzle. Safe to call repeatedly. */
export function runMigrations(targetDb: AppDatabase = legacyDb): void {
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  migrate(targetDb, { migrationsFolder });
}
