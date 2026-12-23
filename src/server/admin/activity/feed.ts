import { and, desc, eq, lt, or, type SQL } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import { activityEvents, users } from "@/server/system/schema";
import { describeActivity, isActivityAction, isActivityArea } from "./catalog";
import { flushActivity } from "./record";

export const ACTIVITY_FEED_PAGE_SIZE = 50;
const ACTIVITY_FEED_MAX_PAGE_SIZE = 100;

export type ActivityFeedRow = {
  id: string;
  userId: string;
  role: "owner" | "member";
  maskedEmail: string;
  area: string;
  action: string;
  phrase: string;
  createdAt: string;
};

export type ActivityFeedPage = {
  rows: ActivityFeedRow[];
  nextCursor: string | null;
  generatedAt: string;
};

export type ActivityFeedUserOption = { id: string; maskedEmail: string };

/** Masked account options for the feed's user filter (system metadata only). */
export function listActivityUserOptions(): ActivityFeedUserOption[] {
  try {
    return systemDb
      .select({ id: users.id, email: users.email })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(200)
      .all()
      .map((row) => ({ id: row.id, maskedEmail: maskEmail(row.email) }));
  } catch {
    return [];
  }
}

export type ActivityFeedQuery = {
  userId?: string | null;
  area?: string | null;
  action?: string | null;
  cursor?: string | null;
  limit?: number;
};

export function encodeActivityCursor(row: { id: string; createdAt: Date }): string {
  return `${row.createdAt.getTime()}_${row.id}`;
}

function parseActivityCursor(
  cursor: string | null | undefined,
): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  const separator = cursor.indexOf("_");
  if (separator <= 0) return null;
  const ms = Number(cursor.slice(0, separator));
  const id = cursor.slice(separator + 1);
  if (!Number.isSafeInteger(ms) || ms <= 0 || !id || id.length > 200) return null;
  return { createdAt: new Date(ms), id };
}

/**
 * Newest-first metadata feed with user/area/action filters and a stable cursor.
 * Joins only the system users table for the masked address and role.
 */
export function getActivityFeed(query: ActivityFeedQuery = {}): ActivityFeedPage {
  flushActivity();
  const requestedLimit = Math.trunc(query.limit ?? ACTIVITY_FEED_PAGE_SIZE);
  const limit = Math.min(
    Math.max(Number.isFinite(requestedLimit) ? requestedLimit : ACTIVITY_FEED_PAGE_SIZE, 1),
    ACTIVITY_FEED_MAX_PAGE_SIZE,
  );
  const filters: SQL[] = [];

  const userId = (query.userId ?? "").trim();
  if (userId) filters.push(eq(activityEvents.userId, userId.slice(0, 200)));

  const area = (query.area ?? "").trim();
  if (isActivityArea(area)) filters.push(eq(activityEvents.area, area));

  const action = (query.action ?? "").trim();
  if (isActivityAction(action)) filters.push(eq(activityEvents.action, action));

  const cursor = parseActivityCursor(query.cursor);
  if (cursor) {
    filters.push(
      or(
        lt(activityEvents.createdAt, cursor.createdAt),
        and(eq(activityEvents.createdAt, cursor.createdAt), lt(activityEvents.id, cursor.id)),
      )!,
    );
  }

  const rows = systemDb
    .select({
      id: activityEvents.id,
      userId: activityEvents.userId,
      area: activityEvents.area,
      action: activityEvents.action,
      createdAt: activityEvents.createdAt,
      email: users.email,
      role: users.role,
    })
    .from(activityEvents)
    .leftJoin(users, eq(users.id, activityEvents.userId))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
    .limit(limit + 1)
    .all();

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const mapped: ActivityFeedRow[] = pageRows.map((row) => ({
    id: row.id,
    userId: row.userId,
    role: row.role === "owner" ? "owner" : "member",
    maskedEmail: maskEmail(row.email ?? ""),
    area: row.area,
    action: row.action,
    phrase: describeActivity(row.action, row.area),
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    rows: mapped,
    nextCursor: hasMore ? encodeActivityCursor(pageRows[pageRows.length - 1]) : null,
    generatedAt: new Date().toISOString(),
  };
}
