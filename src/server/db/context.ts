/**
 * Which database a piece of server code talks to.
 *
 * Lifevels keeps one SQLite file per user (plus a small shared "system"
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
 */
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import type Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { headers } from "next/headers";
import { createSqlite, db as legacyDb, sqlite as legacySqlite, type AppDatabase } from "./client";
import { runMigrations } from "./migrate";
import * as schema from "./schema";
import { seedDefaultsOnFirstBoot } from "./seed";
import { clearUserCache, getCachedUser, setCachedUser } from "../system/user-cache";
import { isAdminDemoUserId } from "@/lib/admin-demo";
import { findUserById, listActiveUsers } from "../system/users";
import {
  areaForPath,
  deviceForUserAgent,
  recordPresence,
  shouldTrackPresence,
} from "../admin/presence";
import { recordPageView } from "../admin/activity/record";

export type UserDb = {
  /** System user id; null for the legacy single database in scripts and tests. */
  userId: string | null;
  /** Absolute path of the SQLite file. */
  path: string;
  db: AppDatabase;
  sqlite: Database.Database;
};

export class UnauthorizedError extends Error {
  readonly status = 401;

  constructor(message = "Not signed in.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

const scope = new AsyncLocalStorage<UserDb>();
const USER_DB_CACHE_LIMIT = 64;

type GlobalWithContextCaches = typeof globalThis & {
  __lifevelsUserDbCache?: Map<string, UserDb>;
};

const globalForContext = globalThis as GlobalWithContextCaches;
const userDbCache = globalForContext.__lifevelsUserDbCache ?? new Map<string, UserDb>();
if (process.env.NODE_ENV !== "production") {
  globalForContext.__lifevelsUserDbCache = userDbCache;
}

function legacyUserDb(): UserDb {
  return { userId: null, path: legacySqlite.name, db: legacyDb, sqlite: legacySqlite };
}

function isOutsideRequestScope(error: unknown): boolean {
  return /outside a request scope/i.test(
    error instanceof Error ? error.message : String(error ?? ""),
  );
}

function lookupRequestUser(userId: string) {
  const cached = getCachedUser(userId);
  if (cached.hit) return cached.user;

  const user = findUserById(userId);
  setCachedUser(userId, user);
  return user;
}

/** The current user's database handles. */
export async function getUserDb(): Promise<UserDb> {
  const scoped = scope.getStore();
  if (scoped) return scoped;

  let headerList: Awaited<ReturnType<typeof headers>>;
  try {
    headerList = await headers();
  } catch (error) {
    if (isOutsideRequestScope(error)) return legacyUserDb();
    throw error;
  }

  const userId = headerList.get("x-lifevels-user")?.trim();
  if (!userId) throw new UnauthorizedError("Missing signed-in user.");

  const rawVersion = headerList.get("x-lifevels-sv")?.trim();
  let sessionVersion = 0;
  if (rawVersion) {
    const parsed = Number(rawVersion);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new UnauthorizedError("Session expired.");
    }
    sessionVersion = parsed;
  }

  const user = lookupRequestUser(userId);
  if (!user || user.status !== "active") {
    throw new UnauthorizedError("Unknown or disabled user.");
  }
  if (sessionVersion !== user.sessionVersion) {
    throw new UnauthorizedError("Session expired.");
  }
  const requestPath = headerList.get("x-lifevels-path") ?? "";
  if (shouldTrackPresence(requestPath, user)) {
    const area = areaForPath(requestPath);
    recordPresence(user.id, {
      area,
      device: deviceForUserAgent(headerList.get("user-agent")),
    });
    recordPageView(user.id, area);
  }
  return openUserDb(user.id);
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

function evictIfNeeded(): void {
  while (userDbCache.size > USER_DB_CACHE_LIMIT) {
    const oldestKey = userDbCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = userDbCache.get(oldestKey);
    userDbCache.delete(oldestKey);
    try {
      oldest?.sqlite.close();
    } catch {
      // already closed
    }
  }
}

/** Closes and evicts the cached database handle for one user (account deletion). */
export function closeUserDb(userId: string): void {
  const cached = userDbCache.get(userId);
  if (!cached) return;
  userDbCache.delete(userId);
  try {
    cached.sqlite.close();
  } catch {
    // already closed
  }
}

/** Closes every cached user database handle (tests and shutdown). */
export function closeAllUserDbs(): void {
  for (const userDb of userDbCache.values()) {
    try {
      userDb.sqlite.close();
    } catch {
      // already closed
    }
  }
  userDbCache.clear();
  clearUserCache();
}

/** Drops cached user lookups so tests can observe changes immediately. */
export function clearUserLookupCache(): void {
  clearUserCache();
}

/** Opens (creating, migrating and seeding on first use) the database of a system user. */
export function openUserDb(userId: string): UserDb {
  const cached = userDbCache.get(userId);
  if (cached) {
    userDbCache.delete(userId);
    userDbCache.set(userId, cached);
    return cached;
  }

  const user = findUserById(userId);
  if (!user || user.status !== "active" || isAdminDemoUserId(user.id)) {
    throw new UnauthorizedError("Unknown or disabled user.");
  }

  const dbPath = path.isAbsolute(user.dbPath)
    ? user.dbPath
    : path.resolve(process.cwd(), user.dbPath);
  const sqlite = createSqlite(dbPath);
  const db: AppDatabase = drizzle(sqlite, { schema });
  try {
    runMigrations(db);
    seedDefaultsOnFirstBoot(db);
  } catch (error) {
    try {
      sqlite.close();
    } catch {
      // already closed
    }
    throw error;
  }

  const userDb: UserDb = { userId: user.id, path: sqlite.name, db, sqlite };
  userDbCache.set(userId, userDb);
  evictIfNeeded();
  return userDb;
}

/**
 * Runs `fn` once per active user inside that user's database scope, one user
 * at a time. A failure for one user is logged and does not stop the others.
 */
export async function forEachUserDb(
  fn: (userDb: UserDb) => Promise<void>,
): Promise<{ ran: number; failed: number; errors: string[] }> {
  const activeUsers = listActiveUsers();
  let ran = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const user of activeUsers) {
    if (isAdminDemoUserId(user.id)) continue;
    ran += 1;
    try {
      const userDb = openUserDb(user.id);
      await runWithUserDb(userDb, () => fn(userDb));
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      errors.push(message);
      console.error(`[users] job failed for ${user.email}: ${message}`);
    }
  }

  return { ran, failed, errors };
}
