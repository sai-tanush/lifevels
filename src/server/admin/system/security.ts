import { and, desc, eq, gte } from "drizzle-orm";
import { addDays, formatInTimeZone } from "@/lib/dates";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import {
  apiTokens,
  authAttempts,
  loginEvents,
  users,
  type LoginReason,
} from "@/server/system/schema";
import { describeAuthAttemptKey, isAuthAttemptAtLimit } from "./rate-limits";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const HOURS_IN_WEEK = 7 * 24;

export const SECURITY_TOP_LIMIT = 10;
export const FAILED_SPIKE_ABSOLUTE = 25;
export const FAILED_SPIKE_MIN = 5;
export const FAILED_SPIKE_FACTOR = 3;
export const RATE_LIMIT_SPIKE_KEYS_HOUR = 5;
export const RATE_LIMIT_SPIKE_HITS_DAY = 25;
export const API_TOKEN_SPIKE_DAY = 10;
export const NEW_USER_SPIKE_DAY = 10;

export type SecuritySpike = {
  kind: "failed_signins" | "rate_limits" | "api_tokens" | "new_users";
  label: string;
  detail: string;
  count: number;
};

export type FailedByReason = {
  reason: LoginReason;
  last24h: number;
  last7d: number;
};

export type FailedByIpPrefix = {
  prefix: string;
  last24h: number;
  last7d: number;
};

export type RateLimitHit = {
  category: string;
  label: string;
  subject: string;
  count: number;
  limit: number | null;
  windowStart: Date;
  last24h: boolean;
};

export type ApiTokenCreation = {
  id: string;
  maskedEmail: string;
  prefix: string;
  createdAt: Date;
  status: "active" | "revoked" | "expired";
};

export type NewUsersDay = {
  date: string;
  count: number;
};

export type SecurityOverview = {
  generatedAt: Date;
  failed: {
    last24h: number;
    last7d: number;
    lastHour: number;
    byReason: FailedByReason[];
    ipPrefixes: FailedByIpPrefix[];
  };
  rateLimits: {
    last24h: number;
    last7d: number;
    atLimitLastHour: number;
    top: RateLimitHit[];
  };
  apiTokens: {
    last24h: number;
    last7d: number;
    recent: ApiTokenCreation[];
  };
  newUsers: {
    days: NewUsersDay[];
    today: number;
    avgPrior6: number;
    total7d: number;
  };
  spikes: SecuritySpike[];
};

export type SpikeInput = {
  failedLastHour: number;
  failed7d: number;
  rateLimitKeysLastHour: number;
  rateLimitHits24h: number;
  tokens24h: number;
  newUsersToday: number;
  newUsersAvgPrior6: number;
};

/** Flags abrupt changes using fixed, documented thresholds. */
export function detectSecuritySpikes(input: SpikeInput): SecuritySpike[] {
  const spikes: SecuritySpike[] = [];
  const hourlyAvg = input.failed7d / HOURS_IN_WEEK;
  if (
    input.failedLastHour >= FAILED_SPIKE_ABSOLUTE ||
    (input.failedLastHour >= FAILED_SPIKE_MIN &&
      input.failedLastHour >= FAILED_SPIKE_FACTOR * hourlyAvg)
  ) {
    spikes.push({
      kind: "failed_signins",
      label: "Failed sign-in spike",
      detail: `${input.failedLastHour} failed sign-in(s) in the last hour; 7-day average ${hourlyAvg.toFixed(2)}/h.`,
      count: input.failedLastHour,
    });
  }
  if (
    input.rateLimitKeysLastHour >= RATE_LIMIT_SPIKE_KEYS_HOUR ||
    input.rateLimitHits24h >= RATE_LIMIT_SPIKE_HITS_DAY
  ) {
    spikes.push({
      kind: "rate_limits",
      label: "Rate-limit spike",
      detail: `${input.rateLimitKeysLastHour} key(s) at their limit in the last hour; ${input.rateLimitHits24h} in 24 h.`,
      count: input.rateLimitKeysLastHour,
    });
  }
  if (input.tokens24h >= API_TOKEN_SPIKE_DAY) {
    spikes.push({
      kind: "api_tokens",
      label: "API token creation spike",
      detail: `${input.tokens24h} API token(s) created in the last 24 h.`,
      count: input.tokens24h,
    });
  }
  if (
    input.newUsersToday >= NEW_USER_SPIKE_DAY &&
    input.newUsersToday >= FAILED_SPIKE_FACTOR * Math.max(1, input.newUsersAvgPrior6)
  ) {
    spikes.push({
      kind: "new_users",
      label: "New-account spike",
      detail: `${input.newUsersToday} new account(s) today; prior 6-day average ${input.newUsersAvgPrior6.toFixed(1)}.`,
      count: input.newUsersToday,
    });
  }
  return spikes;
}

/** Aggregated sign-in, rate-limit, API-token and signup metrics from system metadata. */
export function getSecurityOverview(now: Date = new Date()): SecurityOverview {
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const weekAgo = new Date(now.getTime() - WEEK_MS);
  const hourAgo = new Date(now.getTime() - HOUR_MS);

  const failedRows = systemDb
    .select({
      reason: loginEvents.reason,
      ipTrunc: loginEvents.ipTrunc,
      createdAt: loginEvents.createdAt,
    })
    .from(loginEvents)
    .where(and(eq(loginEvents.success, false), gte(loginEvents.createdAt, weekAgo)))
    .all();

  let failedLast24h = 0;
  let failedLastHour = 0;
  const reasonMap = new Map<LoginReason, { last24h: number; last7d: number }>();
  const ipMap = new Map<string, { last24h: number; last7d: number }>();
  for (const row of failedRows) {
    const inDay = row.createdAt.getTime() >= dayAgo.getTime();
    if (inDay) failedLast24h += 1;
    if (row.createdAt.getTime() >= hourAgo.getTime()) failedLastHour += 1;

    const reason = reasonMap.get(row.reason) ?? { last24h: 0, last7d: 0 };
    reason.last7d += 1;
    if (inDay) reason.last24h += 1;
    reasonMap.set(row.reason, reason);

    const prefix = row.ipTrunc ?? "unknown";
    const ip = ipMap.get(prefix) ?? { last24h: 0, last7d: 0 };
    ip.last7d += 1;
    if (inDay) ip.last24h += 1;
    ipMap.set(prefix, ip);
  }

  const byReason: FailedByReason[] = Array.from(reasonMap.entries())
    .map(([reason, value]) => ({ reason, ...value }))
    .sort((left, right) => right.last7d - left.last7d || left.reason.localeCompare(right.reason));
  const ipPrefixes: FailedByIpPrefix[] = Array.from(ipMap.entries())
    .map(([prefix, value]) => ({ prefix, ...value }))
    .sort(
      (left, right) =>
        right.last7d - left.last7d ||
        right.last24h - left.last24h ||
        left.prefix.localeCompare(right.prefix),
    )
    .slice(0, SECURITY_TOP_LIMIT);

  const attemptRows = systemDb
    .select({
      key: authAttempts.key,
      count: authAttempts.count,
      windowStart: authAttempts.windowStart,
    })
    .from(authAttempts)
    .where(gte(authAttempts.windowStart, weekAgo))
    .all();
  let rateLimitLast24h = 0;
  let rateLimitAtLimitLast7d = 0;
  let rateLimitAtLimitLastHour = 0;
  const rateLimitHits: RateLimitHit[] = [];
  for (const row of attemptRows) {
    if (!isAuthAttemptAtLimit(row.key, row.count)) continue;
    rateLimitAtLimitLast7d += 1;
    const inDay = row.windowStart.getTime() >= dayAgo.getTime();
    if (inDay) rateLimitLast24h += 1;
    if (row.windowStart.getTime() >= hourAgo.getTime()) rateLimitAtLimitLastHour += 1;
    const described = describeAuthAttemptKey(row.key);
    rateLimitHits.push({
      category: described.category,
      label: described.label,
      subject: described.subject,
      count: row.count,
      limit: described.limit,
      windowStart: row.windowStart,
      last24h: inDay,
    });
  }
  rateLimitHits.sort(
    (left, right) =>
      right.windowStart.getTime() - left.windowStart.getTime() || right.count - left.count,
  );

  const tokenRows = systemDb
    .select({
      id: apiTokens.id,
      prefix: apiTokens.prefix,
      createdAt: apiTokens.createdAt,
      revokedAt: apiTokens.revokedAt,
      expiresAt: apiTokens.expiresAt,
      email: users.email,
    })
    .from(apiTokens)
    .leftJoin(users, eq(users.id, apiTokens.userId))
    .where(gte(apiTokens.createdAt, weekAgo))
    .orderBy(desc(apiTokens.createdAt), desc(apiTokens.id))
    .all();
  const tokensLast24h = tokenRows.filter(
    (row) => row.createdAt.getTime() >= dayAgo.getTime(),
  ).length;
  const recentTokens: ApiTokenCreation[] = tokenRows.slice(0, 5).map((row) => {
    let status: ApiTokenCreation["status"] = "active";
    if (row.revokedAt) status = "revoked";
    else if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) status = "expired";
    return {
      id: row.id,
      maskedEmail: maskEmail(row.email ?? ""),
      prefix: row.prefix,
      createdAt: row.createdAt,
      status,
    };
  });

  const today = formatInTimeZone(now);
  const windowStartDay = addDays(today, -6);
  const windowStart = new Date(`${windowStartDay}T00:00:00+05:30`);
  const userRows = systemDb
    .select({ createdAt: users.createdAt })
    .from(users)
    .where(gte(users.createdAt, windowStart))
    .all();
  const dayCounts = new Map<string, number>();
  for (const row of userRows) {
    const day = formatInTimeZone(row.createdAt);
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }
  const days: NewUsersDay[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const date = addDays(today, offset);
    days.push({ date, count: dayCounts.get(date) ?? 0 });
  }
  const todayCount = days[days.length - 1]?.count ?? 0;
  const priorDays = days.slice(0, 6);
  const priorTotal = priorDays.reduce((sum, day) => sum + day.count, 0);
  const avgPrior6 = priorTotal / 6;
  const total7d = days.reduce((sum, day) => sum + day.count, 0);

  const spikes = detectSecuritySpikes({
    failedLastHour,
    failed7d: failedRows.length,
    rateLimitKeysLastHour: rateLimitAtLimitLastHour,
    rateLimitHits24h: rateLimitLast24h,
    tokens24h: tokensLast24h,
    newUsersToday: todayCount,
    newUsersAvgPrior6: avgPrior6,
  });

  return {
    generatedAt: now,
    failed: {
      last24h: failedLast24h,
      last7d: failedRows.length,
      lastHour: failedLastHour,
      byReason,
      ipPrefixes,
    },
    rateLimits: {
      last24h: rateLimitLast24h,
      last7d: rateLimitAtLimitLast7d,
      atLimitLastHour: rateLimitAtLimitLastHour,
      top: rateLimitHits.slice(0, SECURITY_TOP_LIMIT),
    },
    apiTokens: {
      last24h: tokensLast24h,
      last7d: tokenRows.length,
      recent: recentTokens,
    },
    newUsers: {
      days,
      today: todayCount,
      avgPrior6,
      total7d,
    },
    spikes,
  };
}
