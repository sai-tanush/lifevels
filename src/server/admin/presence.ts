import { and, desc, eq, gte, lt } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import {
  PRESENCE_DEVICES,
  userPresence,
  users,
  type PresenceDevice,
  type UserRole,
  type UserStatus,
} from "@/server/system/schema";
import { redact } from "./errors/redact";

export const PRESENCE_THROTTLE_MS = 60_000;
export const PRESENCE_ONLINE_WINDOW_MS = 5 * 60_000;
const PRESENCE_FLUSH_DELAY_MS = 250;

const AREA_RULES: Array<[prefix: string, area: string]> = [
  ["/finance", "Money"],
  ["/tasks", "Tasks"],
  ["/hobbies", "Habits"],
  ["/calendar", "Time Map"],
  ["/gym", "Gym"],
  ["/agent", "Agent"],
  ["/api/v1", "Agent"],
  ["/api/mcp", "Agent"],
  ["/settings", "Settings"],
  ["/dashboard", "Dashboard"],
  ["/daily", "Today"],
  ["/today", "Today"],
  ["/goals", "Goals"],
  ["/body", "Body"],
  ["/learning", "Learning"],
  ["/reviews", "Reviews"],
  ["/analytics", "Analytics"],
  ["/vision", "Vision"],
  ["/admin", "Admin"],
  ["/welcome", "Onboarding"],
  ["/onboarding", "Onboarding"],
  ["/login", "Account"],
  ["/signup", "Account"],
  ["/verify-email", "Account"],
  ["/forgot-password", "Account"],
  ["/reset-password", "Account"],
];

function pathMatches(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function normalizedPath(rawPath: string): string {
  const withoutQuery = (rawPath ?? "").split(/[?#]/, 1)[0]?.trim() ?? "";
  if (!withoutQuery || !withoutQuery.startsWith("/")) return "";
  return withoutQuery.length > 1 ? withoutQuery.replace(/\/+$/, "") : "/";
}

function isAdminPath(path: string): boolean {
  return pathMatches(path, "/admin") || pathMatches(path, "/api/admin");
}

/**
 * Maps a request path to a fixed user-facing area label. Never includes ids,
 * query strings or hashes; unknown routes become "Other".
 */
export function areaForPath(rawPath: string): string {
  const path = normalizedPath(rawPath);
  if (!path) return "Other";
  for (const [prefix, area] of AREA_RULES) {
    if (pathMatches(path, prefix)) return area;
  }
  return "Other";
}

export function deviceForUserAgent(userAgent: string | null | undefined): PresenceDevice {
  const ua = userAgent ?? "";
  return /Mobi|Android|iPhone|iPod|Windows Phone|iPad/i.test(ua) ? "mobile" : "desktop";
}

/**
 * Presence is only recorded for real app pages and the agent API. Health/e2e
 * endpoints, auth/export APIs and static files never count.
 */
export function shouldRecordPresence(rawPath: string): boolean {
  const path = (rawPath ?? "").split(/[?#]/, 1)[0]?.trim() ?? "";
  if (!path.startsWith("/")) return false;
  const lower = path.toLowerCase();
  if (
    lower === "/health" ||
    lower.startsWith("/health/") ||
    lower.startsWith("/api/health") ||
    lower === "/e2e" ||
    lower.startsWith("/e2e/") ||
    lower.startsWith("/api/e2e") ||
    lower.startsWith("/api/auth/") ||
    lower.startsWith("/api/export") ||
    lower.startsWith("/api/backups") ||
    lower.startsWith("/api/push") ||
    lower.startsWith("/api/integrations")
  ) {
    return false;
  }
  const lastSegment = lower.slice(lower.lastIndexOf("/") + 1);
  if (lastSegment.includes(".")) return false;
  if (lower.startsWith("/api/")) {
    return (
      lower === "/api/v1" ||
      lower.startsWith("/api/v1/") ||
      lower === "/api/mcp" ||
      lower.startsWith("/api/mcp/")
    );
  }
  // Unknown paths render a 404 (area "Other"), so they are never an area visit.
  return areaForPath(path) !== "Other";
}

/**
 * Whether a signed-in user's request should update presence and activity.
 * Admin paths only count for an active owner; everyone else should get a 404.
 */
export function shouldTrackPresence(
  rawPath: string,
  viewer: { role: UserRole; status: UserStatus } | null | undefined,
): boolean {
  if (!viewer || viewer.status !== "active") return false;
  if (!shouldRecordPresence(rawPath)) return false;
  const path = normalizedPath(rawPath);
  if (viewer.role !== "owner" && isAdminPath(path)) return false;
  return true;
}

type PendingPresence = {
  userId: string;
  area: string;
  device: PresenceDevice;
  seenAt: number;
};

type PresenceState = {
  lastWrite: Map<string, number>;
  pending: Map<string, PendingPresence>;
  timer: ReturnType<typeof setTimeout> | null;
};

type GlobalWithPresence = typeof globalThis & {
  __lifevelsPresenceState?: PresenceState;
};

const globalForPresence = globalThis as GlobalWithPresence;
const state: PresenceState = globalForPresence.__lifevelsPresenceState ?? {
  lastWrite: new Map(),
  pending: new Map(),
  timer: null,
};
globalForPresence.__lifevelsPresenceState = state;

function scheduleFlush(): void {
  if (state.timer) return;
  const timer = setTimeout(() => {
    state.timer = null;
    flushPresence();
  }, PRESENCE_FLUSH_DELAY_MS);
  timer.unref?.();
  state.timer = timer;
}

/** Writes all queued presence rows in one batch. Errors are swallowed. */
export function flushPresence(now: number = Date.now()): number {
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  if (state.pending.size === 0) return 0;
  const batch = Array.from(state.pending.values());
  state.pending.clear();
  try {
    const updatedAt = new Date(now);
    systemDb.transaction((tx) => {
      for (const entry of batch) {
        const seenAt = new Date(entry.seenAt);
        tx.insert(userPresence)
          .values({
            userId: entry.userId,
            lastSeenAt: seenAt,
            area: entry.area,
            device: entry.device,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: userPresence.userId,
            set: {
              lastSeenAt: seenAt,
              area: entry.area,
              device: entry.device,
              updatedAt,
            },
          })
          .run();
      }
    });
    return batch.length;
  } catch (error) {
    console.error(
      "[admin] presence flush failed:",
      redact(error instanceof Error ? error.message : String(error)).slice(0, 300),
    );
    return 0;
  }
}

/** Clears throttles, queued writes and timers (tests). */
export function resetPresenceState(): void {
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  state.lastWrite.clear();
  state.pending.clear();
}

/**
 * Queues a presence update, throttled to one per user per 60 s per process.
 * Fire-and-forget: the DB write happens in a batched flush and never throws.
 */
export function recordPresence(
  userId: string,
  input: { area: string; device: PresenceDevice },
  now: number = Date.now(),
): boolean {
  try {
    const id = userId?.trim();
    if (!id) return false;
    const last = state.lastWrite.get(id);
    if (last !== undefined && now - last < PRESENCE_THROTTLE_MS) return false;
    const area = input.area.trim().slice(0, 40);
    if (!area) return false;
    const device: PresenceDevice = PRESENCE_DEVICES.includes(input.device)
      ? input.device
      : "desktop";
    state.lastWrite.set(id, now);
    state.pending.set(id, { userId: id, area, device, seenAt: now });
    scheduleFlush();
    return true;
  } catch {
    return false;
  }
}

export type OnlineUser = {
  userId: string;
  maskedEmail: string;
  area: string;
  device: PresenceDevice;
  lastSeenAt: Date;
};

/** Users seen within the window (default 5 min), most recent first. */
export function getOnlineUsers(withinMs: number = PRESENCE_ONLINE_WINDOW_MS): OnlineUser[] {
  flushPresence();
  try {
    const cutoff = new Date(Date.now() - Math.max(0, withinMs));
    const rows = systemDb
      .select({
        userId: userPresence.userId,
        email: users.email,
        area: userPresence.area,
        device: userPresence.device,
        lastSeenAt: userPresence.lastSeenAt,
      })
      .from(userPresence)
      .innerJoin(users, eq(users.id, userPresence.userId))
      .where(and(gte(userPresence.lastSeenAt, cutoff), eq(users.status, "active")))
      .orderBy(desc(userPresence.lastSeenAt))
      .limit(100)
      .all();
    return rows.map((row) => ({
      userId: row.userId,
      maskedEmail: maskEmail(row.email),
      area: row.area,
      device: row.device,
      lastSeenAt: row.lastSeenAt,
    }));
  } catch {
    return [];
  }
}

/** Removes presence rows older than the cutoff (retention job). */
export function purgePresenceBefore(cutoff: Date): number {
  const result = systemDb.delete(userPresence).where(lt(userPresence.lastSeenAt, cutoff)).run();
  return result.changes;
}
