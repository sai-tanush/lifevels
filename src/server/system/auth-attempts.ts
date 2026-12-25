import { eq, lt } from "drizzle-orm";
import { systemDb } from "./client";
import { authAttempts } from "./schema";

export const AUTH_ATTEMPTS_RETENTION_MS = 24 * 60 * 60 * 1000;

export const AUTH_RATE_LIMITS = {
  loginEmail: { limit: 10, windowMs: 15 * 60 * 1000 },
  loginIp: { limit: 30, windowMs: 15 * 60 * 1000 },
  loginOwner: { limit: 20, windowMs: 15 * 60 * 1000 },
  adminReauth: { limit: 5, windowMs: 15 * 60 * 1000 },
  deleteAccount: { limit: 5, windowMs: 15 * 60 * 1000 },
  signupIp: { limit: 5, windowMs: 60 * 60 * 1000 },
  waitlistIp: { limit: 10, windowMs: 60 * 60 * 1000 },
  forgotEmail: { limit: 3, windowMs: 60 * 60 * 1000 },
  forgotIp: { limit: 10, windowMs: 60 * 60 * 1000 },
  resendEmail: { limit: 3, windowMs: 60 * 60 * 1000 },
} as const;

export type AuthAttemptResult = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};

/**
 * Counts one attempt in a fixed window for `key`. The first `limit` attempts
 * in a window are allowed; later ones are refused until the window expires.
 */
export function hitAuthAttempt(
  key: string,
  limit: number,
  windowMs: number,
  now: Date = new Date(),
): AuthAttemptResult {
  const { allowed, remaining, retryAfterMs } = reserveAuthAttempt(key, limit, windowMs, now);
  return { allowed, remaining, retryAfterMs };
}

export type AuthAttemptReservation = AuthAttemptResult & {
  /** Returns a reserved attempt to the window after a valid credential. */
  release: () => void;
};

function releaseAuthAttempt(key: string, windowStartMs: number): void {
  systemDb.transaction((tx) => {
    const row = tx.select().from(authAttempts).where(eq(authAttempts.key, key)).get();
    if (!row || row.windowStart.getTime() !== windowStartMs || row.count <= 0) return;
    if (row.count === 1) {
      tx.delete(authAttempts).where(eq(authAttempts.key, key)).run();
      return;
    }
    tx.update(authAttempts).set({ count: row.count - 1 }).where(eq(authAttempts.key, key)).run();
  });
}

/**
 * Atomically reserves one attempt for `key`. Reserve before checking a
 * password so parallel requests cannot check more guesses than the limit;
 * call `release` on success so valid credentials do not consume the budget.
 */
export function reserveAuthAttempt(
  key: string,
  limit: number,
  windowMs: number,
  now: Date = new Date(),
): AuthAttemptReservation {
  if (!key || !Number.isFinite(limit) || limit <= 0 || !Number.isFinite(windowMs) || windowMs <= 0) {
    return { allowed: false, remaining: 0, retryAfterMs: 0, release: () => {} };
  }
  const nowMs = now.getTime();
  return systemDb.transaction((tx) => {
    const row = tx.select().from(authAttempts).where(eq(authAttempts.key, key)).get();
    const elapsed = row ? nowMs - row.windowStart.getTime() : Number.POSITIVE_INFINITY;
    if (!row || elapsed >= windowMs || elapsed < 0) {
      tx.insert(authAttempts)
        .values({ key, count: 1, windowStart: now })
        .onConflictDoUpdate({
          target: authAttempts.key,
          set: { count: 1, windowStart: now },
        })
        .run();
      let released = false;
      return {
        allowed: 1 <= limit,
        remaining: Math.max(0, limit - 1),
        retryAfterMs: 0,
        release: () => {
          if (released) return;
          released = true;
          releaseAuthAttempt(key, nowMs);
        },
      };
    }
    if (row.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, row.windowStart.getTime() + windowMs - nowMs),
        release: () => {},
      };
    }
    const next = row.count + 1;
    tx.update(authAttempts).set({ count: next }).where(eq(authAttempts.key, key)).run();
    const windowStartMs = row.windowStart.getTime();
    let released = false;
    return {
      allowed: next <= limit,
      remaining: Math.max(0, limit - next),
      retryAfterMs: 0,
      release: () => {
        if (released) return;
        released = true;
        releaseAuthAttempt(key, windowStartMs);
      },
    };
  });
}

/**
 * Reads whether `key` would still be allowed in its current window without
 * recording an attempt. Use it to refuse early without consuming a slot.
 */
export function peekAuthAttempt(
  key: string,
  limit: number,
  windowMs: number,
  now: Date = new Date(),
): AuthAttemptResult {
  if (!key || !Number.isFinite(limit) || limit <= 0 || !Number.isFinite(windowMs) || windowMs <= 0) {
    return { allowed: false, remaining: 0, retryAfterMs: 0 };
  }
  const row = systemDb.select().from(authAttempts).where(eq(authAttempts.key, key)).get();
  if (!row) return { allowed: true, remaining: limit, retryAfterMs: 0 };
  const nowMs = now.getTime();
  const elapsed = nowMs - row.windowStart.getTime();
  if (elapsed >= windowMs || elapsed < 0) {
    return { allowed: true, remaining: limit, retryAfterMs: 0 };
  }
  if (row.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, row.windowStart.getTime() + windowMs - nowMs),
    };
  }
  return { allowed: true, remaining: Math.max(0, limit - row.count), retryAfterMs: 0 };
}

/** Deletes counters whose window started more than a day ago (daily job). */
export function purgeOldAuthAttempts(now: Date = new Date()): number {
  const cutoff = new Date(now.getTime() - AUTH_ATTEMPTS_RETENTION_MS);
  const result = systemDb.delete(authAttempts).where(lt(authAttempts.windowStart, cutoff)).run();
  return result.changes;
}
