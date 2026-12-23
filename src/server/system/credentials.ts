import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { systemDb } from "./client";
import { userCredentials, type UserCredential } from "./schema";

export const BCRYPT_COST = 12;

// A valid cost-12 bcrypt hash used only to keep unknown-account logins as slow
// as real ones. It is not a credential for any account.
const DUMMY_PASSWORD_HASH = "$2b$12$AgtJdyrFExv.zRTfUPquke0lMFbbVFjz8esFknkdrSbTA5huRaK.u";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPasswordHash(password: string, hash: string): Promise<boolean> {
  if (typeof password !== "string" || !password || !hash) return false;
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export function getPasswordCredential(userId: string): UserCredential | null {
  if (!userId) return null;
  return systemDb
    .select()
    .from(userCredentials)
    .where(eq(userCredentials.userId, userId))
    .get() ?? null;
}

export function hasPasswordCredential(userId: string): boolean {
  return getPasswordCredential(userId) !== null;
}

/** Creates or replaces the user's bcrypt credential (cost 12). */
export async function setPasswordCredential(userId: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  const now = new Date();
  systemDb
    .insert(userCredentials)
    .values({
      userId,
      passwordHash,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userCredentials.userId,
      set: { passwordHash, updatedAt: now },
    })
    .run();
}

export function deletePasswordCredential(userId: string): boolean {
  if (!userId) return false;
  const result = systemDb
    .delete(userCredentials)
    .where(eq(userCredentials.userId, userId))
    .run();
  return result.changes > 0;
}

/** Runs a bcrypt compare against a dummy hash so unknown accounts take similar time. */
export async function runDummyPasswordCheck(password: string): Promise<void> {
  try {
    await bcrypt.compare(password || "x", DUMMY_PASSWORD_HASH);
  } catch {
    // ignore
  }
}

/** Verifies a password against the stored credential; unknown users get a dummy compare. */
export async function verifyUserPassword(userId: string, password: string): Promise<boolean> {
  const credential = getPasswordCredential(userId);
  if (!credential) {
    await runDummyPasswordCheck(password);
    return false;
  }
  return verifyPasswordHash(password, credential.passwordHash);
}
