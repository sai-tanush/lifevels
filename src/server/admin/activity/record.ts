import { headers } from "next/headers";
import { and, eq, lt, sql } from "drizzle-orm";
import { formatInTimeZone } from "@/lib/dates";
import { systemDb } from "@/server/system/client";
import { activityDaily, activityEvents } from "@/server/system/schema";
import { redact } from "../errors/redact";
import {
  areaForAction,
  isActivityAction,
  isActivityArea,
  type ActivityAction,
  type ActivityArea,
} from "./catalog";

export const ACTIVITY_FLUSH_INTERVAL_MS = 5_000;
export const ACTIVITY_BUFFER_LIMIT = 200;
export const IST_TIMEZONE = "Asia/Kolkata";

type PendingEvent = {
  userId: string;
  area: ActivityArea;
  action: ActivityAction;
  createdAt: Date;
};

type ActivityState = {
  pending: PendingEvent[];
  timer: ReturnType<typeof setTimeout> | null;
  lastViewArea: Map<string, string>;
};

type GlobalWithActivity = typeof globalThis & {
  __planvellActivityState?: ActivityState;
};

const globalForActivity = globalThis as GlobalWithActivity;
const state: ActivityState = globalForActivity.__planvellActivityState ?? {
  pending: [],
  timer: null,
  lastViewArea: new Map(),
};
globalForActivity.__planvellActivityState = state;

/** IST calendar day ("YYYY-MM-DD") used for every daily rollup. */
export function istDayOf(date: Date): string {
  return formatInTimeZone(date, IST_TIMEZONE);
}

function clearTimer(): void {
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
}

function scheduleFlush(): void {
  if (state.timer) return;
  const timer = setTimeout(() => {
    state.timer = null;
    flushActivity();
  }, ACTIVITY_FLUSH_INTERVAL_MS);
  timer.unref?.();
  state.timer = timer;
}

/**
 * Writes queued events to activity_events and upserts IST daily counts into
 * activity_daily. Errors are swallowed so capture never affects a user action.
 */
export function flushActivity(now: number = Date.now()): number {
  clearTimer();
  if (state.pending.length === 0) return 0;
  const batch = state.pending.splice(0, state.pending.length);
  try {
    const updatedAt = new Date(now);
    const counts = new Map<
      string,
      { userId: string; day: string; area: ActivityArea; count: number }
    >();
    for (const event of batch) {
      const day = istDayOf(event.createdAt);
      const key = `${event.userId}\u0000${day}\u0000${event.area}`;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { userId: event.userId, day, area: event.area, count: 1 });
    }
    systemDb.transaction((tx) => {
      tx.insert(activityEvents)
        .values(
          batch.map((event) => ({
            userId: event.userId,
            area: event.area,
            action: event.action,
            createdAt: event.createdAt,
          })),
        )
        .run();
      for (const entry of counts.values()) {
        tx.insert(activityDaily)
          .values({
            userId: entry.userId,
            day: entry.day,
            area: entry.area,
            count: entry.count,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: [activityDaily.userId, activityDaily.day, activityDaily.area],
            set: {
              count: sql`${activityDaily.count} + ${entry.count}`,
              updatedAt,
            },
          })
          .run();
      }
    });
    return batch.length;
  } catch (error) {
    console.error(
      "[admin] activity flush failed:",
      redact(error instanceof Error ? error.message : String(error)).slice(0, 300),
    );
    return 0;
  }
}

/** Clears buffered events, timer and per-user page-view dedupe state (tests). */
export function resetActivityState(): void {
  clearTimer();
  state.pending.length = 0;
  state.lastViewArea.clear();
}

/** Number of events waiting for the next flush (tests and diagnostics). */
export function pendingActivityCount(): number {
  return state.pending.length;
}

/**
 * Queues one metadata-only event. Unknown actions/areas are rejected by the
 * closed vocabulary; the call never throws.
 */
export function recordActivity(
  userId: string,
  area: string,
  action: string,
  now: number = Date.now(),
): boolean {
  try {
    const id = userId?.trim();
    if (!id || id.length > 200) return false;
    if (!isActivityAction(action)) return false;
    if (!isActivityArea(area)) return false;
    if (!Number.isFinite(now)) return false;
    state.pending.push({
      userId: id,
      area,
      action,
      createdAt: new Date(now),
    });
    if (state.pending.length >= ACTIVITY_BUFFER_LIMIT) {
      flushActivity(now);
    } else {
      scheduleFlush();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * One page.view per area change per user. Called from the presence call site;
 * repeated requests in the same area are ignored without touching the buffer.
 */
export function recordPageView(userId: string, area: string, now: number = Date.now()): boolean {
  try {
    const id = userId?.trim();
    if (!id || !isActivityArea(area)) return false;
    if (state.lastViewArea.get(id) === area) return false;
    state.lastViewArea.set(id, area);
    return recordActivity(id, area, "page.view", now);
  } catch {
    return false;
  }
}

async function currentRequestUserId(): Promise<string | null> {
  try {
    const list = await headers();
    return list.get("x-planvell-user")?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Thin wrapper for server actions: runs `fn`, then buffers one closed-enum
 * activity event for the signed-in user. Capture errors never affect `fn`.
 */
export async function withActivity<T>(
  action: ActivityAction,
  fn: () => Promise<T> | T,
): Promise<T> {
  const result = await fn();
  try {
    if (isActivityAction(action)) {
      const area = areaForAction(action);
      const userId = await currentRequestUserId();
      if (area && userId) recordActivity(userId, area, action);
    }
  } catch {
    // capture is best-effort and must never break the action
  }
  return result;
}

/** Deletes activity metadata older than the retention cutoff (90 days). */
export function purgeActivityBefore(cutoff: Date): { events: number; daily: number } {
  try {
    flushActivity();
    const cutoffDay = istDayOf(cutoff);
    const events = systemDb
      .delete(activityEvents)
      .where(lt(activityEvents.createdAt, cutoff))
      .run().changes;
    const daily = systemDb
      .delete(activityDaily)
      .where(lt(activityDaily.day, cutoffDay))
      .run().changes;
    return { events, daily };
  } catch (error) {
    console.error(
      "[admin] activity retention failed:",
      redact(error instanceof Error ? error.message : String(error)).slice(0, 300),
    );
    return { events: 0, daily: 0 };
  }
}

/** Whether a user has any recorded activity event (tests/diagnostics). */
export function hasActivityFor(userId: string): boolean {
  const row = systemDb
    .select({ id: activityEvents.id })
    .from(activityEvents)
    .where(and(eq(activityEvents.userId, userId), sql`1 = 1`))
    .limit(1)
    .get();
  return Boolean(row);
}
