import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { systemDb } from "./client";

/** Applies all pending migrations from ./drizzle-system. Safe to call repeatedly. */
export function runSystemMigrations(): void {
  const migrationsFolder = path.resolve(process.cwd(), "drizzle-system");
  migrate(systemDb, { migrationsFolder });
}
