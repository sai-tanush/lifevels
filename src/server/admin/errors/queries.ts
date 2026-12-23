import { and, count, desc, eq, gte, inArray, isNotNull, type SQL } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import {
  APP_ERROR_STATUSES,
  appErrorHits,
  appErrors,
  users,
  type AppErrorRow,
  type AppErrorStatus,
} from "@/server/system/schema";
import { ERROR_HITS_CAP, ERROR_SOURCES, isRegressed, type ErrorSource } from "./record";

export const ERROR_LIST_LIMIT = 200;
export const ERROR_SPARKLINE_HOURS = 24;
export const ERROR_RANGE_VALUES = ["24h", "7d", "30d", "all"] as const;
export type ErrorRange = (typeof ERROR_RANGE_VALUES)[number];

export type AdminErrorListItem = AppErrorRow & { regressed: boolean };

export type AdminErrorListFilters = {
  status?: string;
  source?: string;
  range?: string;
  now?: Date;
};

export type AdminErrorDetail = {
  error: AdminErrorListItem;
  affectedUsers: Array<{ userId: string; maskedEmail: string }>;
  sparkline: Array<{ start: Date; count: number }>;
  hitsRecorded: number;
  sparkedCount: number;
};

export function parseErrorStatus(value: string | null | undefined): AppErrorStatus | "all" {
  const clean = (value ?? "").trim().toLowerCase();
  return (APP_ERROR_STATUSES as readonly string[]).includes(clean)
    ? (clean as AppErrorStatus)
    : "all";
}

export function parseErrorSource(value: string | null | undefined): ErrorSource | "all" {
  const clean = (value ?? "").trim().toLowerCase();
  return (ERROR_SOURCES as readonly string[]).includes(clean) ? (clean as ErrorSource) : "all";
}

export function parseErrorRange(value: string | null | undefined): ErrorRange {
  const clean = (value ?? "").trim().toLowerCase();
  return (ERROR_RANGE_VALUES as readonly string[]).includes(clean)
    ? (clean as ErrorRange)
    : "all";
}

function rangeCutoff(range: string | undefined, now: Date): Date | null {
  const dayMs = 24 * 60 * 60 * 1000;
  switch (parseErrorRange(range)) {
    case "24h":
      return new Date(now.getTime() - dayMs);
    case "7d":
      return new Date(now.getTime() - 7 * dayMs);
    case "30d":
      return new Date(now.getTime() - 30 * dayMs);
    default:
      return null;
  }
}

/** Grouped errors, newest activity first, with status/source/range filters. */
export function listAdminErrors(filters: AdminErrorListFilters = {}): AdminErrorListItem[] {
  const now = filters.now ?? new Date();
  const clauses: SQL[] = [];

  const status = parseErrorStatus(filters.status);
  if (status !== "all") clauses.push(eq(appErrors.status, status));

  const source = parseErrorSource(filters.source);
  if (source !== "all") clauses.push(eq(appErrors.source, source));

  const cutoff = rangeCutoff(filters.range, now);
  if (cutoff) clauses.push(gte(appErrors.lastSeen, cutoff));

  const rows = systemDb
    .select()
    .from(appErrors)
    .where(clauses.length > 0 ? and(...clauses) : undefined)
    .orderBy(desc(appErrors.lastSeen), desc(appErrors.count), desc(appErrors.id))
    .limit(ERROR_LIST_LIMIT)
    .all();

  return rows.map((row) => ({ ...row, regressed: isRegressed(row) }));
}

export type AdminErrorCounts = {
  open: number;
  resolved: number;
  ignored: number;
  total: number;
};

export function countAdminErrors(): AdminErrorCounts {
  const rows = systemDb
    .select({ status: appErrors.status, value: count() })
    .from(appErrors)
    .groupBy(appErrors.status)
    .all();
  const counts: AdminErrorCounts = { open: 0, resolved: 0, ignored: 0, total: 0 };
  for (const row of rows) {
    if (row.status === "open") counts.open = row.value;
    else if (row.status === "resolved") counts.resolved = row.value;
    else if (row.status === "ignored") counts.ignored = row.value;
    counts.total += row.value;
  }
  return counts;
}

function buildSparkline(
  hits: Array<{ at: Date }>,
  now: Date,
): Array<{ start: Date; count: number }> {
  const hourMs = 60 * 60 * 1000;
  const end = now.getTime() + 1;
  const start = end - ERROR_SPARKLINE_HOURS * hourMs;
  const buckets = Array.from({ length: ERROR_SPARKLINE_HOURS }, (_, index) => ({
    start: new Date(start + index * hourMs),
    count: 0,
  }));
  for (const hit of hits) {
    const at = hit.at.getTime();
    if (at < start || at >= end) continue;
    const index = Math.min(
      ERROR_SPARKLINE_HOURS - 1,
      Math.max(0, Math.floor((at - start) / hourMs)),
    );
    buckets[index].count += 1;
  }
  return buckets;
}

/** Detail view data: redacted row, masked affected users and hourly sparkline. */
export function getAdminErrorDetail(
  id: string,
  now: Date = new Date(),
): AdminErrorDetail | null {
  const cleanId = (id ?? "").trim().slice(0, 200);
  if (!cleanId) return null;
  const row = systemDb.select().from(appErrors).where(eq(appErrors.id, cleanId)).get();
  if (!row) return null;

  const hits = systemDb
    .select()
    .from(appErrorHits)
    .where(eq(appErrorHits.errorId, cleanId))
    .orderBy(desc(appErrorHits.at))
    .limit(ERROR_HITS_CAP)
    .all();

  const userIds = Array.from(
    new Set(
      systemDb
        .select({ userId: appErrorHits.userId })
        .from(appErrorHits)
        .where(and(eq(appErrorHits.errorId, cleanId), isNotNull(appErrorHits.userId)))
        .all()
        .map((hit) => hit.userId)
        .filter((value): value is string => Boolean(value)),
    ),
  );

  const emailById = new Map<string, string>();
  if (userIds.length > 0) {
    for (let index = 0; index < userIds.length; index += 400) {
      const chunk = userIds.slice(index, index + 400);
      const rows = systemDb
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(inArray(users.id, chunk))
        .all();
      for (const user of rows) emailById.set(user.id, user.email);
    }
  }

  const affectedUsers = userIds.map((userId) => {
    const email = emailById.get(userId);
    return {
      userId,
      maskedEmail: email ? maskEmail(email) : "Deleted user",
    };
  });

  const sparkline = buildSparkline(hits, now);
  const sparkedCount = sparkline.reduce((total, bucket) => total + bucket.count, 0);

  return {
    error: { ...row, regressed: isRegressed(row) },
    affectedUsers,
    sparkline,
    hitsRecorded: hits.length,
    sparkedCount,
  };
}
