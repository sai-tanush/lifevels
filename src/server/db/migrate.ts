import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db } from "./client";

/** Applies all pending migrations from ./drizzle. Safe to call repeatedly. */
export function runMigrations(): void {
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  migrate(db, { migrationsFolder });
}
