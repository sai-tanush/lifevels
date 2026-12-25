import fs from "node:fs";
import path from "node:path";
import { and, count, eq, isNotNull, lte, ne, notLike } from "drizzle-orm";
import { parseAllowedEmails } from "@/lib/auth/google-signin";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { ADMIN_DEMO_USER_PREFIX, isAdminDemoEmail, isAdminDemoUserId } from "@/lib/admin-demo";
import { getEffectiveSignupPolicy } from "@/server/admin/system/signup-policy";
import { invalidateUserTokens } from "./auth-tokens";
import { systemDb } from "./client";
import { deletePasswordCredential } from "./credentials";
import { appDatabasePath, memberDatabasePath } from "./paths";
import { clearUserCache } from "./user-cache";
import { apiTokens, authTokens, userCredentials, users, type User } from "./schema";

export type SignInRefusal = "not_allowed" | "disabled" | "deletion_due" | "max_users";

export type UpsertUserResult =
  | { ok: true; user: User; created: boolean; reason: null; deletionCancelled?: true }
  | { ok: false; user: null; created: false; reason: SignInRefusal };

export type UpsertUserInput = {
  email: string;
  name?: string | null;
  image?: string | null;
  now?: Date;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeUserEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidUserEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email);
}

/** The configured owner address (`OWNER_EMAIL`, else the first `ALLOWED_EMAILS`, else owner@localhost). */
export function configuredOwnerEmail(): string {
  const explicit = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (explicit) return explicit;
  const first = [...parseAllowedEmails(process.env.ALLOWED_EMAILS)][0];
  return first || "owner@localhost";
}

export function findUserById(id: string): User | null {
  if (!id) return null;
  return systemDb.select().from(users).where(eq(users.id, id)).get() ?? null;
}

export function findUserByEmail(email: string): User | null {
  const normalized = normalizeUserEmail(email);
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
    .where(and(eq(users.status, "active"), notLike(users.id, `${ADMIN_DEMO_USER_PREFIX}%`)))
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

function ownerHasOtherUsers(userId: string): boolean {
  const others =
    systemDb
      .select({ value: count() })
      .from(users)
      .where(and(ne(users.id, userId), notLike(users.id, `${ADMIN_DEMO_USER_PREFIX}%`)))
      .get()?.value ?? 0;
  return others > 0;
}

export const DELETION_COOLING_OFF_MS = 24 * 60 * 60 * 1000;
export const DELETION_DUE_MESSAGE = AUTH_MESSAGES.accountDeletionDue;

/** True once the cooling-off has elapsed and the account is pending purge. */
export function isDeletionDue(
  user: Pick<User, "deletionScheduledAt">,
  now: Date = new Date(),
): boolean {
  const scheduledFor = user.deletionScheduledAt;
  return Boolean(scheduledFor && scheduledFor.getTime() <= now.getTime());
}

export type ScheduleUserDeletionResult =
  | {
      ok: true;
      user: User;
      scheduledFor: Date;
      sessionVersion: number;
      alreadyScheduled?: true;
    }
  | { ok: false; reason: "not_found" | "owner_has_other_users" };

export type DeleteUserAccountResult =
  { ok: true; user: User } | { ok: false; reason: "not_found" | "owner_has_other_users" };

/**
 * Schedules an account for permanent deletion after the 24-hour cooling-off
 * and bumps the session version so every device is signed out. The owner keeps
 * the existing rule: their own deletion is refused while other users exist.
 */
export function scheduleUserDeletion(
  userId: string,
  now: Date = new Date(),
): ScheduleUserDeletionResult {
  const user = findUserById(userId);
  if (!user || isAdminDemoUserId(user.id)) return { ok: false, reason: "not_found" };
  if (user.role === "owner" && ownerHasOtherUsers(user.id)) {
    return { ok: false, reason: "owner_has_other_users" };
  }
  if (user.deletionScheduledAt) {
    return {
      ok: true,
      user,
      scheduledFor: user.deletionScheduledAt,
      sessionVersion: user.sessionVersion,
      alreadyScheduled: true,
    };
  }
  const scheduledFor = new Date(now.getTime() + DELETION_COOLING_OFF_MS);
  const sessionVersion = user.sessionVersion + 1;
  systemDb
    .update(users)
    .set({ deletionScheduledAt: scheduledFor, sessionVersion })
    .where(eq(users.id, userId))
    .run();
  clearUserCache(userId);
  const updated = findUserById(userId) ?? {
    ...user,
    deletionScheduledAt: scheduledFor,
    sessionVersion,
  };
  return { ok: true, user: updated, scheduledFor, sessionVersion };
}

/** Clears a pending deletion after a successful sign-in, only before it is due. */
export function cancelScheduledDeletionOnSignIn(
  user: User,
  now: Date = new Date(),
): { user: User; cancelled: boolean } {
  if (user.status !== "active") return { user, cancelled: false };
  if (!user.deletionScheduledAt || isDeletionDue(user, now)) {
    return { user, cancelled: false };
  }
  systemDb.update(users).set({ deletionScheduledAt: null }).where(eq(users.id, user.id)).run();
  clearUserCache(user.id);
  const updated = findUserById(user.id) ?? { ...user, deletionScheduledAt: null };
  return { user: updated, cancelled: true };
}

/** Clears a scheduled deletion from the admin panel (any scheduled time). */
export function cancelUserDeletionSchedule(userId: string): boolean {
  const user = findUserById(userId);
  if (!user || !user.deletionScheduledAt) return false;
  systemDb.update(users).set({ deletionScheduledAt: null }).where(eq(users.id, userId)).run();
  clearUserCache(userId);
  return true;
}

/** Accounts whose cooling-off has elapsed, excluding demo accounts. */
export function listUsersDueForDeletion(now: Date = new Date()): User[] {
  return systemDb
    .select()
    .from(users)
    .where(
      and(
        isNotNull(users.deletionScheduledAt),
        lte(users.deletionScheduledAt, now),
        notLike(users.id, `${ADMIN_DEMO_USER_PREFIX}%`),
      ),
    )
    .orderBy(users.deletionScheduledAt)
    .all();
}

/**
 * Deletes a user's account: removes their system row and database files.
 * The owner cannot delete themselves while other users exist. Callers must
 * close any cached database handle for the user first.
 */
export function deleteUserAccount(userId: string): DeleteUserAccountResult {
  const user = findUserById(userId);
  if (!user) return { ok: false, reason: "not_found" };
  if (user.role === "owner" && ownerHasOtherUsers(user.id)) {
    return { ok: false, reason: "owner_has_other_users" };
  }
  systemDb.delete(users).where(eq(users.id, userId)).run();
  systemDb.delete(userCredentials).where(eq(userCredentials.userId, userId)).run();
  systemDb.delete(authTokens).where(eq(authTokens.userId, userId)).run();
  systemDb.delete(apiTokens).where(eq(apiTokens.userId, userId)).run();
  clearUserCache(userId);
  removeDatabaseFiles(user.dbPath);
  return { ok: true, user };
}

export function deleteUser(id: string): boolean {
  const user = findUserById(id);
  if (!user) return false;
  systemDb.delete(users).where(eq(users.id, id)).run();
  systemDb.delete(userCredentials).where(eq(userCredentials.userId, id)).run();
  systemDb.delete(authTokens).where(eq(authTokens.userId, id)).run();
  systemDb.delete(apiTokens).where(eq(apiTokens.userId, id)).run();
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
 * Resolves the sign-up policy for a new account: SIGNUP_MODE, ALLOWED_EMAILS,
 * OWNER_EMAIL and MAX_USERS. Shared by Google sign-in and email sign-up.
 */
export function resolveNewAccountPolicy(
  rawEmail: string,
): { ok: true; email: string; isOwner: boolean } | { ok: false; reason: SignInRefusal } {
  const email = normalizeUserEmail(rawEmail);
  if (!email || !EMAIL_PATTERN.test(email)) return { ok: false, reason: "not_allowed" };
  if (isAdminDemoEmail(email)) return { ok: false, reason: "not_allowed" };

  const ownerEmail = configuredOwnerEmail();
  const policy = getEffectiveSignupPolicy();
  if (policy.mode !== "open" && !policy.allowedEmails.includes(email) && email !== ownerEmail) {
    return { ok: false, reason: "not_allowed" };
  }

  if (policy.maxUsers !== null) {
    const total =
      systemDb
        .select({ value: count() })
        .from(users)
        .where(notLike(users.id, `${ADMIN_DEMO_USER_PREFIX}%`))
        .get()?.value ?? 0;
    if (total >= policy.maxUsers) return { ok: false, reason: "max_users" };
  }

  const existingOwner = getOwner();
  return { ok: true, email, isOwner: email === ownerEmail && !existingOwner };
}

/**
 * Creates a new account row using the shared sign-up policy. Does not open or
 * create the user's database file.
 */
export function createUserAccount(input: {
  email: string;
  name?: string | null;
  image?: string | null;
  emailVerifiedAt?: Date | null;
  lastLoginAt?: Date | null;
}): UpsertUserResult {
  const policy = resolveNewAccountPolicy(input.email);
  if (!policy.ok) return refuse(policy.reason);

  const id = crypto.randomUUID();
  const now = new Date();
  const dbPath = policy.isOwner ? appDatabasePath() : memberDatabasePath(id);
  systemDb
    .insert(users)
    .values({
      id,
      email: policy.email,
      name: input.name ?? null,
      image: input.image ?? null,
      dbPath,
      role: policy.isOwner ? "owner" : "member",
      status: "active",
      createdAt: now,
      lastLoginAt: input.lastLoginAt ?? null,
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      sessionVersion: 0,
    })
    .run();
  clearUserCache(id);
  const user = findUserById(id);
  if (!user) throw new Error("Failed to create user.");
  return { ok: true, user, created: true, reason: null };
}

/** Marks an account's email as verified. Returns true only when it changed. */
export function markUserEmailVerified(userId: string, verifiedAt: Date = new Date()): boolean {
  const user = findUserById(userId);
  if (!user) return false;
  if (user.emailVerifiedAt) return false;
  systemDb.update(users).set({ emailVerifiedAt: verifiedAt }).where(eq(users.id, userId)).run();
  clearUserCache(userId);
  return true;
}

/**
 * Invalidates every existing session for this user by bumping the session
 * version. Returns the new version, or null when the user doesn't exist.
 */
export function bumpSessionVersion(userId: string): number | null {
  const next = systemDb.transaction((tx) => {
    const user = tx.select().from(users).where(eq(users.id, userId)).get();
    if (!user) return null;
    const version = user.sessionVersion + 1;
    tx.update(users).set({ sessionVersion: version }).where(eq(users.id, userId)).run();
    return version;
  });
  clearUserCache(userId);
  return next;
}

/**
 * Creates or updates the account for a verified Google sign-in, applying
 * SIGNUP_MODE, ALLOWED_EMAILS, OWNER_EMAIL, MAX_USERS and disabled status.
 * Existing accounts may always sign in unless disabled.
 *
 * Signing in with Google proves ownership of the mailbox: an unverified
 * password sign-up is marked verified and its password credential is removed
 * (defence against pre-hijacking), along with any pending tokens.
 */
export function upsertUserOnSignIn(input: UpsertUserInput): UpsertUserResult {
  const email = normalizeUserEmail(input.email);
  if (!email || !EMAIL_PATTERN.test(email)) return refuse("not_allowed");
  if (isAdminDemoEmail(email)) return refuse("not_allowed");

  const existing = findUserByEmail(email);
  if (existing) {
    if (isAdminDemoUserId(existing.id)) return refuse("not_allowed");
    if (existing.status === "disabled") return refuse("disabled");
    const now = input.now ?? new Date();
    if (isDeletionDue(existing, now)) return refuse("deletion_due");

    const adopted = adoptOwnerIfEligible(existing);
    const wasUnverified = !adopted.emailVerifiedAt;
    const updates: Partial<typeof users.$inferInsert> = {
      lastLoginAt: now,
      emailVerifiedAt: adopted.emailVerifiedAt ?? now,
    };
    if (input.name !== undefined) updates.name = input.name;
    if (input.image !== undefined) updates.image = input.image;
    systemDb.update(users).set(updates).where(eq(users.id, adopted.id)).run();
    if (wasUnverified) {
      deletePasswordCredential(adopted.id);
      invalidateUserTokens(adopted.id, undefined, now);
    }
    clearUserCache(adopted.id);
    const user = findUserById(adopted.id) ?? adopted;
    const cancellation = cancelScheduledDeletionOnSignIn(user, now);
    return cancellation.cancelled
      ? { ok: true, user: cancellation.user, created: false, reason: null, deletionCancelled: true }
      : { ok: true, user: cancellation.user, created: false, reason: null };
  }

  const now = input.now ?? new Date();
  return createUserAccount({
    email,
    name: input.name,
    image: input.image,
    emailVerifiedAt: now,
    lastLoginAt: now,
  });
}

/**
 * Returns the owner account, creating it (and adopting an existing row with
 * the configured owner email) when missing. Used by password sign-in.
 */
export function ensureOwner(): User {
  const current = getOwner();
  if (current) {
    if (!current.emailVerifiedAt) {
      const now = new Date();
      systemDb.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, current.id)).run();
      deletePasswordCredential(current.id);
      invalidateUserTokens(current.id, undefined, now);
      bumpSessionVersion(current.id);
      clearUserCache(current.id);
      return findUserById(current.id) ?? current;
    }
    return current;
  }

  const email = configuredOwnerEmail();
  const existing = findUserByEmail(email);
  if (existing) {
    const now = new Date();
    const wasUnverified = !existing.emailVerifiedAt;
    systemDb
      .update(users)
      .set({
        role: "owner",
        dbPath: appDatabasePath(),
        emailVerifiedAt: existing.emailVerifiedAt ?? now,
      })
      .where(eq(users.id, existing.id))
      .run();
    if (wasUnverified) {
      deletePasswordCredential(existing.id);
      invalidateUserTokens(existing.id, undefined, now);
      bumpSessionVersion(existing.id);
    }
    clearUserCache(existing.id);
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
      emailVerifiedAt: now,
    })
    .run();
  clearUserCache(id);
  const created = findUserById(id);
  if (!created) throw new Error("Failed to create owner account.");
  return created;
}
