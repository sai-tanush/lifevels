import fs from "node:fs";
import path from "node:path";
import { count, eq, ne } from "drizzle-orm";
import { isEmailAllowed, parseAllowedEmails, resolveSignupMode } from "@/lib/auth/google-signin";
import { systemDb } from "./client";
import { appDatabasePath, memberDatabasePath } from "./paths";
import { clearUserCache } from "./user-cache";
import { users, type User } from "./schema";

export type SignInRefusal = "not_allowed" | "disabled" | "max_users";

export type UpsertUserResult =
  | { ok: true; user: User; created: boolean; reason: null }
  | { ok: false; user: null; created: false; reason: SignInRefusal };

export type UpsertUserInput = {
  email: string;
  name?: string | null;
  image?: string | null;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** The configured owner address (`OWNER_EMAIL`, else the first `ALLOWED_EMAILS`, else owner@localhost). */
export function configuredOwnerEmail(): string {
  const explicit = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (explicit) return explicit;
  const first = [...parseAllowedEmails(process.env.ALLOWED_EMAILS)][0];
  return first || "owner@localhost";
}

function configuredMaxUsers(): number | null {
  const raw = process.env.MAX_USERS?.trim();
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) return null;
  return parsed;
}

export function findUserById(id: string): User | null {
  if (!id) return null;
  return systemDb.select().from(users).where(eq(users.id, id)).get() ?? null;
}

export function findUserByEmail(email: string): User | null {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return systemDb.select().from(users).where(eq(users.email, normalized)).get() ?? null;
}

export function getOwner(): User | null {
  return systemDb.select().from(users).where(eq(users.role, "owner")).get() ?? null;
}

export function listActiveUsers(): User[] {
  return systemDb
    .select()
    .from(users)
    .where(eq(users.status, "active"))
    .orderBy(users.createdAt)
    .all();
}

export function touchLastLogin(id: string): void {
  systemDb.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, id)).run();
}

function removeDatabaseFiles(dbPath: string): void {
  if (!dbPath) return;
  const resolved = path.isAbsolute(dbPath) ? dbPath : path.resolve(process.cwd(), dbPath);
  if (resolved === path.parse(resolved).root) return;
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(`${resolved}${suffix}`, { force: true });
    } catch {
      // best effort: the system row is already gone
    }
  }
}

export type DeleteUserAccountResult =
  | { ok: true; user: User }
  | { ok: false; reason: "not_found" | "owner_has_other_users" };

/**
 * Deletes a user's account: removes their system row and database files.
 * The owner cannot delete themselves while other users exist. Callers must
 * close any cached database handle for the user first.
 */
export function deleteUserAccount(userId: string): DeleteUserAccountResult {
  const user = findUserById(userId);
  if (!user) return { ok: false, reason: "not_found" };
  if (user.role === "owner") {
    const others =
      systemDb.select({ value: count() }).from(users).where(ne(users.id, userId)).get()?.value ??
      0;
    if (others > 0) return { ok: false, reason: "owner_has_other_users" };
  }
  systemDb.delete(users).where(eq(users.id, userId)).run();
  clearUserCache(userId);
  removeDatabaseFiles(user.dbPath);
  return { ok: true, user };
}

export function deleteUser(id: string): boolean {
  const user = findUserById(id);
  if (!user) return false;
  systemDb.delete(users).where(eq(users.id, id)).run();
  clearUserCache(id);
  removeDatabaseFiles(user.dbPath);
  return true;
}

function refuse(reason: SignInRefusal): UpsertUserResult {
  return { ok: false, user: null, created: false, reason };
}

function adoptOwnerIfEligible(user: User): User {
  if (user.role === "owner") return user;
  if (user.email !== configuredOwnerEmail()) return user;
  if (getOwner()) return user;
  systemDb
    .update(users)
    .set({ role: "owner", dbPath: appDatabasePath() })
    .where(eq(users.id, user.id))
    .run();
  return findUserById(user.id) ?? user;
}

/**
 * Creates or updates the account for a verified Google sign-in, applying
 * SIGNUP_MODE, ALLOWED_EMAILS, OWNER_EMAIL, MAX_USERS and disabled status.
 * Existing accounts may always sign in unless disabled.
 */
export function upsertUserOnSignIn(input: UpsertUserInput): UpsertUserResult {
  const email = normalizeEmail(input.email);
  if (!email || !EMAIL_PATTERN.test(email)) return refuse("not_allowed");

  const existing = findUserByEmail(email);
  if (existing) {
    if (existing.status === "disabled") return refuse("disabled");

    const adopted = adoptOwnerIfEligible(existing);
    const updates: Partial<typeof users.$inferInsert> = { lastLoginAt: new Date() };
    if (input.name !== undefined) updates.name = input.name;
    if (input.image !== undefined) updates.image = input.image;
    systemDb.update(users).set(updates).where(eq(users.id, adopted.id)).run();
    clearUserCache(adopted.id);
    const user = findUserById(adopted.id) ?? adopted;
    return { ok: true, user, created: false, reason: null };
  }

  const ownerEmail = configuredOwnerEmail();
  const mode = resolveSignupMode();
  if (mode !== "open" && !isEmailAllowed(email) && email !== ownerEmail) {
    return refuse("not_allowed");
  }

  const maxUsers = configuredMaxUsers();
  if (maxUsers !== null) {
    const total = systemDb.select({ value: count() }).from(users).get()?.value ?? 0;
    if (total >= maxUsers) return refuse("max_users");
  }

  const existingOwner = getOwner();
  const isOwner = email === ownerEmail && !existingOwner;
  const id = crypto.randomUUID();
  const now = new Date();
  const dbPath = isOwner ? appDatabasePath() : memberDatabasePath(id);

  systemDb
    .insert(users)
    .values({
      id,
      email,
      name: input.name ?? null,
      image: input.image ?? null,
      dbPath,
      role: isOwner ? "owner" : "member",
      status: "active",
      createdAt: now,
      lastLoginAt: now,
    })
    .run();

  const user = findUserById(id);
  if (!user) throw new Error("Failed to create user.");
  return { ok: true, user, created: true, reason: null };
}

/**
 * Returns the owner account, creating it (and adopting an existing row with
 * the configured owner email) when missing. Used by password sign-in.
 */
export function ensureOwner(): User {
  const current = getOwner();
  if (current) return current;

  const email = configuredOwnerEmail();
  const existing = findUserByEmail(email);
  if (existing) {
    systemDb
      .update(users)
      .set({ role: "owner", dbPath: appDatabasePath() })
      .where(eq(users.id, existing.id))
      .run();
    const adopted = findUserById(existing.id);
    if (!adopted) throw new Error("Failed to adopt owner account.");
    return adopted;
  }

  const id = crypto.randomUUID();
  const now = new Date();
  systemDb
    .insert(users)
    .values({
      id,
      email,
      name: null,
      image: null,
      dbPath: appDatabasePath(),
      role: "owner",
      status: "active",
      createdAt: now,
      lastLoginAt: now,
    })
    .run();
  const created = findUserById(id);
  if (!created) throw new Error("Failed to create owner account.");
  return created;
}
