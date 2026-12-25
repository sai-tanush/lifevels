import { and, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import {
  adminAudit,
  agentRuns,
  apiTokens,
  emailOutbox,
  loginEvents,
  systemSettings,
  userCredentials,
  userPresence,
  users,
} from "@/server/system/schema";
import type { LoginMethod, LoginReason, PresenceDevice } from "@/server/system/schema";
import { getUserDbSize } from "./db-size";
import { userAgentAutoApplyOffKey, userAgentDailyCapKey } from "./keys";
import { inferSignInMethods, type SignInMethods } from "./methods";
import { AGENT_DAILY_CAP_MAX } from "@/lib/agent-models";

export const USERS_PAGE_SIZE = 25;
export const PRESENCE_ONLINE_MS = 5 * 60 * 1000;
export const LOGIN_EVENT_HISTORY_LIMIT = 20;
export const EMAIL_HISTORY_LIMIT = 30;
export const AUDIT_HISTORY_LIMIT = 25;

export type UserSort = "created" | "lastSeen" | "dbSize";

export type UserListQuery = {
  q?: string;
  status?: string;
  role?: string;
  method?: string;
  verified?: string;
  lastSeen?: string;
  sort?: string;
  cursor?: string | null;
  limit?: number;
  now?: Date;
};

export type AdminUserListRow = {
  id: string;
  maskedEmail: string;
  name: string | null;
  role: "owner" | "member";
  status: "active" | "disabled";
  verified: boolean;
  emailVerifiedAt: Date | null;
  methods: SignInMethods;
  createdAt: Date;
  deletionScheduledAt: Date | null;
  lastSeenAt: Date | null;
  area: string | null;
  device: PresenceDevice | null;
  online: boolean;
  dbSize: number | null;
};

export type AdminUserListPage = {
  rows: AdminUserListRow[];
  nextCursor: string | null;
  total: number;
  pageSize: number;
  sort: UserSort;
};

export type AdminTokenSummary = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  autoApply: boolean;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
};

export type AdminLoginEvent = {
  id: string;
  createdAt: Date;
  emailMasked: string;
  method: LoginMethod;
  success: boolean;
  reason: LoginReason;
  uaFamily: string;
  ipTrunc: string | null;
};

export type AdminEmailHistoryItem = {
  id: string;
  template: string;
  status: string;
  attempts: number;
  createdAt: Date;
  sentAt: Date | null;
};

export type AdminAuditItem = {
  id: string;
  action: string;
  actorId: string;
  detailJson: string;
  createdAt: Date;
};

export type AdminAgentUsage = {
  totalRuns: number;
  runsLast7Days: number;
  autoApplied: number;
  tokensIn: number;
  tokensOut: number;
  lastRunAt: Date | null;
};

export type AdminUserAgentControls = {
  autoApplyOff: boolean;
  dailyCap: number | null;
};

export type AdminUserDetail = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: "owner" | "member";
  status: "active" | "disabled";
  createdAt: Date;
  lastLoginAt: Date | null;
  emailVerifiedAt: Date | null;
  deletionScheduledAt: Date | null;
  sessionVersion: number;
  hasPassword: boolean;
  methods: SignInMethods;
  dbSize: number | null;
  presence: {
    area: string;
    device: PresenceDevice;
    lastSeenAt: Date;
    online: boolean;
  } | null;
  tokens: AdminTokenSummary[];
  loginEvents: AdminLoginEvent[];
  emailHistory: AdminEmailHistoryItem[];
  auditEntries: AdminAuditItem[];
  agentCounters: AdminAgentUsage;
  agentControls: AdminUserAgentControls;
};

function parseSort(value: string | undefined): UserSort {
  if (value === "lastSeen" || value === "dbSize") return value;
  return "created";
}

function parseLimit(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return USERS_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(value), 1), 100);
}

function parseMinAgeMs(value: string | undefined): number | "never" | null {
  switch (value) {
    case "24h":
      return 24 * 60 * 60 * 1000;
    case "7d":
      return 7 * 24 * 60 * 60 * 1000;
    case "30d":
      return 30 * 24 * 60 * 60 * 1000;
    case "never":
      return "never";
    default:
      return null;
  }
}

function sortValue(row: AdminUserListRow, sort: UserSort): number {
  if (sort === "created") return row.createdAt.getTime();
  if (sort === "lastSeen") return row.lastSeenAt ? row.lastSeenAt.getTime() : -1;
  return row.dbSize ?? -1;
}

function compareRows(a: AdminUserListRow, b: AdminUserListRow, sort: UserSort): number {
  const diff = sortValue(b, sort) - sortValue(a, sort);
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

type DecodedCursor = { sort: UserSort; value: number; id: string };

export function encodeUserCursor(row: AdminUserListRow, sort: UserSort): string {
  const payload: DecodedCursor = { sort, value: sortValue(row, sort), id: row.id };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeUserCursor(cursor: string | null | undefined, sort: UserSort): DecodedCursor | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Partial<DecodedCursor>;
    if (parsed.sort !== sort || typeof parsed.value !== "number" || !Number.isFinite(parsed.value)) {
      return null;
    }
    if (typeof parsed.id !== "string" || !parsed.id) return null;
    return { sort, value: parsed.value, id: parsed.id };
  } catch {
    return null;
  }
}

function isAfterCursor(row: AdminUserListRow, cursor: DecodedCursor, sort: UserSort): boolean {
  const value = sortValue(row, sort);
  if (value < cursor.value) return true;
  if (value > cursor.value) return false;
  return row.id > cursor.id;
}

/**
 * Metadata-only user list: cursor pagination (25/page), search by name or
 * email, filters and sorting. Never reads a user database; DB size comes from
 * stat() of the file (cached 60s).
 */
export function listAdminUsers(query: UserListQuery = {}): AdminUserListPage {
  const now = query.now ?? new Date();
  const sort = parseSort(query.sort);
  const pageSize = parseLimit(query.limit);
  const search = (query.q ?? "").trim().toLowerCase().slice(0, 200);
  const status = query.status === "active" || query.status === "disabled" ? query.status : null;
  const role = query.role === "owner" || query.role === "member" ? query.role : null;
  const method =
    query.method === "google" || query.method === "password" || query.method === "both"
      ? query.method
      : null;
  const verified = query.verified === "yes" || query.verified === "no" ? query.verified : null;
  const lastSeenFilter = parseMinAgeMs(query.lastSeen);

  const rawRows = systemDb
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      image: users.image,
      role: users.role,
      status: users.status,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      emailVerifiedAt: users.emailVerifiedAt,
      deletionScheduledAt: users.deletionScheduledAt,
      dbPath: users.dbPath,
      credentialUserId: userCredentials.userId,
      presenceArea: userPresence.area,
      presenceDevice: userPresence.device,
      presenceLastSeenAt: userPresence.lastSeenAt,
    })
    .from(users)
    .leftJoin(userCredentials, eq(userCredentials.userId, users.id))
    .leftJoin(userPresence, eq(userPresence.userId, users.id))
    .all();

  const nowMs = now.getTime();
  const emailById = new Map(rawRows.map((row) => [row.id, row.email.toLowerCase()]));
  let rows: AdminUserListRow[] = rawRows.map((row) => {
    const hasPassword = row.credentialUserId !== null;
    const lastSeenCandidates = [row.lastLoginAt?.getTime() ?? null, row.presenceLastSeenAt?.getTime() ?? null].filter(
      (value): value is number => value !== null,
    );
    const lastSeenMs = lastSeenCandidates.length > 0 ? Math.max(...lastSeenCandidates) : null;
    const lastSeenAt = lastSeenMs === null ? null : new Date(lastSeenMs);
    const online = row.presenceLastSeenAt ? nowMs - row.presenceLastSeenAt.getTime() <= PRESENCE_ONLINE_MS : false;
    return {
      id: row.id,
      maskedEmail: maskEmail(row.email),
      name: row.name,
      role: row.role,
      status: row.status,
      verified: row.emailVerifiedAt !== null,
      emailVerifiedAt: row.emailVerifiedAt,
      methods: inferSignInMethods(hasPassword, row.image),
      createdAt: row.createdAt,
      deletionScheduledAt: row.deletionScheduledAt,
      lastSeenAt,
      area: row.presenceArea ?? null,
      device: row.presenceDevice ?? null,
      online,
      dbSize: getUserDbSize(row.dbPath, nowMs),
    };
  });

  if (search) {
    rows = rows.filter(
      (row) =>
        (emailById.get(row.id) ?? "").includes(search) ||
        (row.name ?? "").toLowerCase().includes(search),
    );
  }
  if (status) rows = rows.filter((row) => row.status === status);
  if (role) rows = rows.filter((row) => row.role === role);
  if (method) rows = rows.filter((row) => row.methods === method);
  if (verified === "yes") rows = rows.filter((row) => row.verified);
  if (verified === "no") rows = rows.filter((row) => !row.verified);
  if (lastSeenFilter === "never") {
    rows = rows.filter((row) => row.lastSeenAt === null);
  } else if (lastSeenFilter !== null) {
    const cutoff = nowMs - lastSeenFilter;
    rows = rows.filter((row) => row.lastSeenAt !== null && row.lastSeenAt.getTime() >= cutoff);
  }

  rows.sort((a, b) => compareRows(a, b, sort));
  const total = rows.length;
  const cursor = decodeUserCursor(query.cursor, sort);
  const afterCursor = cursor ? rows.filter((row) => isAfterCursor(row, cursor, sort)) : rows;
  const pageRows = afterCursor.slice(0, pageSize);
  const hasMore = afterCursor.length > pageSize;
  return {
    rows: pageRows,
    nextCursor: hasMore && pageRows.length > 0 ? encodeUserCursor(pageRows[pageRows.length - 1], sort) : null,
    total,
    pageSize,
    sort,
  };
}

export function getUserAgentControls(userId: string): AdminUserAgentControls {
  const keys = [userAgentAutoApplyOffKey(userId), userAgentDailyCapKey(userId)];
  const rows = systemDb
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, keys))
    .all();
  const map = new Map(rows.map((row) => [row.key, row.value]));
  const offRaw = map.get(keys[0]);
  const capRaw = map.get(keys[1]);
  let dailyCap: number | null = null;
  if (capRaw !== undefined) {
    const parsed = Number(capRaw);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= AGENT_DAILY_CAP_MAX) dailyCap = parsed;
  }
  return {
    autoApplyOff: offRaw === "true" || offRaw === "1",
    dailyCap,
  };
}

function countAgentRuns(userId: string, since?: Date) {
  return (
    systemDb
      .select({ value: sql<number>`count(*)` })
      .from(agentRuns)
      .where(since ? and(eq(agentRuns.userId, userId), gte(agentRuns.createdAt, since)) : eq(agentRuns.userId, userId))
      .get()?.value ?? 0
  );
}

export function getUserAgentUsage(userId: string, now: Date = new Date()): AdminAgentUsage {
  try {
    const totals = systemDb
      .select({
        totalRuns: sql<number>`count(*)`,
        autoApplied: sql<number>`coalesce(sum(case when ${agentRuns.autoApplied} = 1 then 1 else 0 end), 0)`,
        tokensIn: sql<number>`coalesce(sum(${agentRuns.tokensIn}), 0)`,
        tokensOut: sql<number>`coalesce(sum(${agentRuns.tokensOut}), 0)`,
        lastRunAt: sql<number | null>`max(${agentRuns.createdAt})`,
      })
      .from(agentRuns)
      .where(eq(agentRuns.userId, userId))
      .get();
    const lastRunMs = totals?.lastRunAt ?? null;
    return {
      totalRuns: Number(totals?.totalRuns ?? 0),
      runsLast7Days: Number(countAgentRuns(userId, new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000))),
      autoApplied: Number(totals?.autoApplied ?? 0),
      tokensIn: Number(totals?.tokensIn ?? 0),
      tokensOut: Number(totals?.tokensOut ?? 0),
      lastRunAt: lastRunMs === null ? null : new Date(Number(lastRunMs)),
    };
  } catch {
    return {
      totalRuns: 0,
      runsLast7Days: 0,
      autoApplied: 0,
      tokensIn: 0,
      tokensOut: 0,
      lastRunAt: null,
    };
  }
}

function listLoginEventsForUser(userId: string, email: string): AdminLoginEvent[] {
  const masked = maskEmail(email);
  return systemDb
    .select()
    .from(loginEvents)
    .where(
      or(
        eq(loginEvents.userId, userId),
        and(isNull(loginEvents.userId), eq(loginEvents.emailMasked, masked)),
      ),
    )
    .orderBy(desc(loginEvents.createdAt), desc(loginEvents.id))
    .limit(LOGIN_EVENT_HISTORY_LIMIT)
    .all()
    .map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      emailMasked: row.emailMasked,
      method: row.method,
      success: row.success,
      reason: row.reason,
      uaFamily: row.uaFamily,
      ipTrunc: row.ipTrunc,
    }));
}

function listTokensForUser(userId: string, now: Date): AdminTokenSummary[] {
  return systemDb
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      prefix: apiTokens.prefix,
      scopesJson: apiTokens.scopesJson,
      autoApply: apiTokens.autoApply,
      createdAt: apiTokens.createdAt,
      lastUsedAt: apiTokens.lastUsedAt,
      revokedAt: apiTokens.revokedAt,
      expiresAt: apiTokens.expiresAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt))
    .limit(100)
    .all()
    .map((row) => {
      const active =
        row.revokedAt === null && (!row.expiresAt || row.expiresAt.getTime() > now.getTime());
      return {
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        scopes: Array.isArray(row.scopesJson)
          ? row.scopesJson.filter((scope): scope is string => typeof scope === "string")
          : [],
        autoApply: row.autoApply,
        createdAt: row.createdAt,
        lastUsedAt: row.lastUsedAt,
        revokedAt: row.revokedAt,
        expiresAt: row.expiresAt,
        active,
      };
    });
}

function listEmailHistoryForUser(userId: string): AdminEmailHistoryItem[] {
  return systemDb
    .select({
      id: emailOutbox.id,
      template: emailOutbox.template,
      status: emailOutbox.status,
      attempts: emailOutbox.attempts,
      createdAt: emailOutbox.createdAt,
      sentAt: emailOutbox.sentAt,
    })
    .from(emailOutbox)
    .where(eq(emailOutbox.userId, userId))
    .orderBy(desc(emailOutbox.createdAt), desc(emailOutbox.id))
    .limit(EMAIL_HISTORY_LIMIT)
    .all();
}

function listAuditForUser(userId: string): AdminAuditItem[] {
  return systemDb
    .select({
      id: adminAudit.id,
      action: adminAudit.action,
      actorId: adminAudit.actorId,
      detailJson: adminAudit.detailJson,
      createdAt: adminAudit.createdAt,
    })
    .from(adminAudit)
    .where(and(eq(adminAudit.targetType, "user"), eq(adminAudit.targetId, userId)))
    .orderBy(desc(adminAudit.createdAt), desc(adminAudit.id))
    .limit(AUDIT_HISTORY_LIMIT)
    .all();
}

/** Metadata-only detail for one user. Never opens the user's database. */
export function getUserDetail(userId: string, now: Date = new Date()): AdminUserDetail | null {
  const id = userId?.trim();
  if (!id) return null;
  const user = systemDb.select().from(users).where(eq(users.id, id)).get();
  if (!user) return null;

  const credential = systemDb
    .select({ userId: userCredentials.userId })
    .from(userCredentials)
    .where(eq(userCredentials.userId, user.id))
    .get();
  const hasPassword = Boolean(credential);
  const presenceRow = systemDb
    .select()
    .from(userPresence)
    .where(eq(userPresence.userId, user.id))
    .get();

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    emailVerifiedAt: user.emailVerifiedAt,
    deletionScheduledAt: user.deletionScheduledAt,
    sessionVersion: user.sessionVersion,
    hasPassword,
    methods: inferSignInMethods(hasPassword, user.image),
    dbSize: getUserDbSize(user.dbPath, now.getTime()),
    presence: presenceRow
      ? {
          area: presenceRow.area,
          device: presenceRow.device,
          lastSeenAt: presenceRow.lastSeenAt,
          online: now.getTime() - presenceRow.lastSeenAt.getTime() <= PRESENCE_ONLINE_MS,
        }
      : null,
    tokens: listTokensForUser(user.id, now),
    loginEvents: listLoginEventsForUser(user.id, user.email),
    emailHistory: listEmailHistoryForUser(user.id),
    auditEntries: listAuditForUser(user.id),
    agentCounters: getUserAgentUsage(user.id, now),
    agentControls: getUserAgentControls(user.id),
  };
}
