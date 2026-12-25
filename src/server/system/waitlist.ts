import { desc } from "drizzle-orm";
import { systemDb } from "./client";
import { waitlist } from "./schema";

export const WAITLIST_DEFAULT_SOURCE = "landing";
export const WAITLIST_SOURCE_PATTERN = /^[a-z0-9_-]{1,64}$/;

export const WAITLIST_SUCCESS_MESSAGE =
  "You're on the list. You can sign up with this email once a place opens up.";
export const WAITLIST_OPEN_MESSAGE =
  "Sign-ups are open right now. Create an account instead of joining the waitlist.";
export const WAITLIST_RATE_LIMITED_MESSAGE =
  "Too many waitlist requests from this connection. Try again in a little while.";

export function normalizeWaitlistEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function isValidWaitlistEmail(email: string): boolean {
  return email.length > 0 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizeWaitlistSource(raw: unknown): string {
  const source = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return WAITLIST_SOURCE_PATTERN.test(source) ? source : WAITLIST_DEFAULT_SOURCE;
}

export type AddWaitlistResult = { added: boolean };

/**
 * Stores one waitlist email (lowercased). Duplicate addresses are ignored so
 * the caller can return the same success message without revealing existence.
 */
export function addWaitlistEmail(input: {
  email: string;
  source?: string | null;
  now?: Date;
}): AddWaitlistResult {
  const email = normalizeWaitlistEmail(input.email);
  if (!isValidWaitlistEmail(email)) return { added: false };
  const result = systemDb
    .insert(waitlist)
    .values({
      email,
      source: normalizeWaitlistSource(input.source),
      createdAt: input.now ?? new Date(),
    })
    .onConflictDoNothing({ target: waitlist.email })
    .run();
  return { added: result.changes > 0 };
}

export type WaitlistEntry = {
  id: string;
  email: string;
  source: string;
  createdAt: Date;
};

/** Waitlist entries for the admin panel, newest first. */
export function listWaitlistEntries(limit = 200): WaitlistEntry[] {
  return systemDb
    .select({
      id: waitlist.id,
      email: waitlist.email,
      source: waitlist.source,
      createdAt: waitlist.createdAt,
    })
    .from(waitlist)
    .orderBy(desc(waitlist.createdAt), desc(waitlist.email))
    .limit(limit)
    .all();
}
