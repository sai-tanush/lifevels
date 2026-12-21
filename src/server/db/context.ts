/**
 * Which database a piece of server code talks to.
 *
 * Planvell keeps one SQLite file per user (plus a small shared "system"
 * database of accounts, see docs/MULTI_USER.md). All app code gets the
 * current user's database through `getDb()`; nothing imports a global `db`.
 *
 * Resolution order:
 *   1. An explicit scope from `runWithUserDb()` (scheduled jobs, tests, scripts).
 *   2. The signed-in user of the current request (set by middleware).
 *   3. Outside any request (CLI scripts, unit tests): the legacy single
 *      database at DATABASE_PATH.
 * Inside a request with no signed-in user it throws, so data can never leak
 * to an anonymous request.
 *
 * CONTRACT STUB: today steps 1 and 3 work; step 2 is implemented by the
 * multi-user core task. Signatures here are final.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type Database from "better-sqlite3";
import { db as legacyDb, sqlite as legacySqlite, type AppDatabase } from "./client";

export type UserDb = {
  /** System user id; null for the legacy single database in scripts and tests. */
  userId: string | null;
  /** Absolute path of the SQLite file. */
  path: string;
  db: AppDatabase;
  sqlite: Database.Database;
};

const scope = new AsyncLocalStorage<UserDb>();

function legacyUserDb(): UserDb {
  return { userId: null, path: legacySqlite.name, db: legacyDb, sqlite: legacySqlite };
}

/** The current user's database handles. */
export async function getUserDb(): Promise<UserDb> {
  const scoped = scope.getStore();
  if (scoped) return scoped;
  return legacyUserDb();
}

/** The current user's Drizzle database. Call at the top of every server function that reads or writes data. */
export async function getDb(): Promise<AppDatabase> {
  return (await getUserDb()).db;
}

/** The current user's id, or null outside multi-user contexts (scripts, tests). */
export async function getCurrentUserId(): Promise<string | null> {
  return (await getUserDb()).userId;
}

/** Runs `fn` with `userDb` as the current database (jobs, tests, scripts). */
export function runWithUserDb<T>(userDb: UserDb, fn: () => T): T {
  return scope.run(userDb, fn);
}

/** Opens (creating, migrating and seeding on first use) the database of a system user. */
export function openUserDb(userId: string): UserDb {
  void userId;
  return legacyUserDb();
}

/**
 * Runs `fn` once per active user inside that user's database scope, one user
 * at a time. A failure for one user is logged and does not stop the others.
 */
export async function forEachUserDb(
  fn: (userDb: UserDb) => Promise<void>,
): Promise<{ ran: number; failed: number; errors: string[] }> {
  const userDb = legacyUserDb();
  try {
    await runWithUserDb(userDb, () => fn(userDb));
    return { ran: 1, failed: 0, errors: [] };
  } catch (error) {
    return { ran: 1, failed: 1, errors: [error instanceof Error ? error.message : String(error)] };
  }
}
