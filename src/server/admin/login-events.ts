import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import {
  loginEvents,
  type LoginEventRow,
  type LoginMethod,
  type LoginReason,
} from "@/server/system/schema";
import { redact } from "./errors/redact";

export type UaFamily = "Chrome" | "Safari" | "Firefox" | "Edge" | "Other";

export function uaFamily(userAgent: string | null | undefined): UaFamily {
  const ua = userAgent ?? "";
  if (/Edg\//i.test(ua) || /Edge\//i.test(ua) || /EdgA\//i.test(ua) || /EdgiOS\//i.test(ua)) {
    return "Edge";
  }
  if (/Firefox\//i.test(ua) || /FxiOS\//i.test(ua)) return "Firefox";
  if (/Chrome\//i.test(ua) || /CriOS\//i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua)) return "Safari";
  return "Other";
}

export function isMobileUserAgent(userAgent: string | null | undefined): boolean {
  return /Mobi|Android|iPhone|iPod|Windows Phone/i.test(userAgent ?? "");
}

/** "Chrome mobile" / "Safari desktop" etc. Never stores the raw UA. */
export function describeUserAgent(userAgent: string | null | undefined): string {
  return `${uaFamily(userAgent)} ${isMobileUserAgent(userAgent) ? "mobile" : "desktop"}`;
}

/**
 * Truncates an IP address: IPv4 to /24, IPv6 to /48. Returns null for
 * missing or unrecognisable values; the raw address is never stored.
 */
export function truncateIp(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || /^unknown$/i.test(trimmed)) return null;

  let addr = trimmed;
  if (addr.startsWith("[")) {
    const end = addr.indexOf("]");
    if (end <= 1) return null;
    addr = addr.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(addr)) {
    addr = addr.slice(0, addr.lastIndexOf(":"));
  }

  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr);
  if (mapped) addr = mapped[1];

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(addr)) {
    const parts = addr.split(".").map(Number);
    if (parts.some((part) => part < 0 || part > 255)) return null;
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }

  if (addr.includes(":")) {
    const head = addr.split("::")[0] ?? "";
    const groups = head.split(":").filter(Boolean);
    if (groups.length >= 3) {
      const firstThree = groups.slice(0, 3);
      if (!firstThree.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return null;
      return `${firstThree.map((group) => group.toLowerCase()).join(":")}::/48`;
    }
    return "::/48";
  }

  return null;
}

export type RecordLoginEventInput = {
  userId?: string | null;
  email?: string | null;
  method: LoginMethod;
  success: boolean;
  reason: LoginReason;
  ip?: string | null;
  userAgent?: string | null;
  now?: Date;
};

/** Records one sign-in attempt. Never throws into the login path. */
export function recordLoginEvent(input: RecordLoginEventInput): boolean {
  try {
    systemDb
      .insert(loginEvents)
      .values({
        userId: input.userId ?? null,
        emailMasked: maskEmail((input.email ?? "").trim().toLowerCase()),
        method: input.method,
        success: input.success,
        reason: input.reason,
        ipTrunc: truncateIp(input.ip),
        uaFamily: describeUserAgent(input.userAgent),
        createdAt: input.now ?? new Date(),
      })
      .run();
    return true;
  } catch (error) {
    console.error(
      "[admin] failed to record login event:",
      redact(error instanceof Error ? error.message : String(error)).slice(0, 300),
    );
    return false;
  }
}

export type LoginEventSummary = {
  id: string;
  emailMasked: string;
  method: LoginMethod;
  success: boolean;
  reason: LoginReason;
  uaFamily: string;
  createdAt: Date;
};

function toSummary(row: LoginEventRow): LoginEventSummary {
  return {
    id: row.id,
    emailMasked: row.emailMasked,
    method: row.method,
    success: row.success,
    reason: row.reason,
    uaFamily: row.uaFamily,
    createdAt: row.createdAt,
  };
}

export function countFailedLoginsSince(since: Date): number {
  return (
    systemDb
      .select({ value: sql<number>`count(*)` })
      .from(loginEvents)
      .where(and(eq(loginEvents.success, false), gte(loginEvents.createdAt, since)))
      .get()?.value ?? 0
  );
}

export function listRecentFailedLogins(limit = 5): LoginEventSummary[] {
  return systemDb
    .select()
    .from(loginEvents)
    .where(eq(loginEvents.success, false))
    .orderBy(desc(loginEvents.createdAt), desc(loginEvents.id))
    .limit(Math.max(1, Math.min(limit, 50)))
    .all()
    .map(toSummary);
}

export function purgeLoginEventsBefore(cutoff: Date): number {
  const result = systemDb.delete(loginEvents).where(lt(loginEvents.createdAt, cutoff)).run();
  return result.changes;
}
