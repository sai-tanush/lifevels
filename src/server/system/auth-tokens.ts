import crypto from "node:crypto";
import { and, eq, isNotNull, isNull, lte, or } from "drizzle-orm";
import { systemDb } from "./client";
import { authTokens, type AuthTokenType } from "./schema";

export const TOKEN_BYTES = 32;
export const VERIFY_EMAIL_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 60 minutes

export function ttlForTokenType(type: AuthTokenType): number {
  return type === "verify_email" ? VERIFY_EMAIL_TTL_MS : PASSWORD_RESET_TTL_MS;
}

export function hashAuthToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashesMatch(stored: string, computed: string): boolean {
  const left = Buffer.from(stored);
  const right = Buffer.from(computed);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export type IssuedAuthToken = {
  token: string;
  tokenId: string;
  expiresAt: Date;
};

/**
 * Generates a random token, stores only its SHA-256 hash, and invalidates any
 * older unused tokens of the same type for that user.
 */
export function issueAuthToken({
  userId,
  type,
  now = new Date(),
  ttlMs = ttlForTokenType(type),
}: {
  userId: string;
  type: AuthTokenType;
  now?: Date;
  ttlMs?: number;
}): IssuedAuthToken {
  const token = crypto.randomBytes(TOKEN_BYTES).toString("base64url");
  const tokenHash = hashAuthToken(token);
  const tokenId = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + ttlMs);
  systemDb.transaction((tx) => {
    tx.update(authTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(authTokens.userId, userId),
          eq(authTokens.type, type),
          isNull(authTokens.usedAt),
        ),
      )
      .run();
    tx.insert(authTokens)
      .values({
        id: tokenId,
        userId,
        type,
        tokenHash,
        expiresAt,
        usedAt: null,
        createdAt: now,
      })
      .run();
  });
  return { token, tokenId, expiresAt };
}

export type AuthTokenCheckResult =
  | { ok: true; userId: string; tokenId: string; type: AuthTokenType; expiresAt: Date }
  | { ok: false; reason: "invalid" | "expired" | "used" };

/** Looks up a token without consuming it. */
export function peekAuthToken(
  token: string,
  type: AuthTokenType,
  now: Date = new Date(),
): AuthTokenCheckResult {
  if (typeof token !== "string" || !token.trim()) return { ok: false, reason: "invalid" };
  const computedHash = hashAuthToken(token.trim());
  const row = systemDb
    .select()
    .from(authTokens)
    .where(eq(authTokens.tokenHash, computedHash))
    .get();
  if (!row || !hashesMatch(row.tokenHash, computedHash)) {
    return { ok: false, reason: "invalid" };
  }
  if (row.type !== type) return { ok: false, reason: "invalid" };
  if (row.usedAt) return { ok: false, reason: "used" };
  if (row.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  return {
    ok: true,
    userId: row.userId,
    tokenId: row.id,
    type: row.type,
    expiresAt: row.expiresAt,
  };
}

/** Validates and consumes a token exactly once. */
export function consumeAuthToken(
  token: string,
  type: AuthTokenType,
  now: Date = new Date(),
): AuthTokenCheckResult {
  const check = peekAuthToken(token, type, now);
  if (!check.ok) return check;
  const result = systemDb
    .update(authTokens)
    .set({ usedAt: now })
    .where(and(eq(authTokens.id, check.tokenId), isNull(authTokens.usedAt)))
    .run();
  if (result.changes !== 1) return { ok: false, reason: "used" };
  return check;
}

/** Marks all unused tokens for a user (optionally one type) as used. */
export function invalidateUserTokens(
  userId: string,
  type?: AuthTokenType,
  now: Date = new Date(),
): number {
  const condition = type
    ? and(eq(authTokens.userId, userId), eq(authTokens.type, type), isNull(authTokens.usedAt))
    : and(eq(authTokens.userId, userId), isNull(authTokens.usedAt));
  const result = systemDb.update(authTokens).set({ usedAt: now }).where(condition).run();
  return result.changes;
}

/** Deletes used and expired tokens (daily system job). */
export function purgeAuthTokens(now: Date = new Date()): number {
  const result = systemDb
    .delete(authTokens)
    .where(or(isNotNull(authTokens.usedAt), lte(authTokens.expiresAt, now)))
    .run();
  return result.changes;
}
