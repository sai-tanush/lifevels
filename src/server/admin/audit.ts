import { and, desc, eq, gte, like, lt, or, type SQL } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import { adminAudit, type AdminAuditRow } from "@/server/system/schema";
import { truncateIp } from "./login-events";

export const ADMIN_AUDIT_DETAIL_MAX_BYTES = 2048;
export const ADMIN_AUDIT_PAGE_SIZE = 50;

const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|credential|payee|amount/i;
const EMAIL_PATTERN = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/g;
const JWT_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const LONG_TOKEN_PATTERN = /\b[A-Za-z0-9_-]{24,}\b/g;
const LONG_DIGITS_PATTERN = /\b\d{6,}\b/g;
const AMOUNT_PATTERN = /(?:₹|Rs\.?|\$|€|£)\s?\d[\d,]*(?:\.\d+)?/gi;
const MAX_STRING = 600;
const MAX_ITEMS = 50;
const MAX_DEPTH = 5;

function redactString(value: string): string {
  return value
    .replace(JWT_PATTERN, "[redacted]")
    .replace(EMAIL_PATTERN, (match) => maskEmail(match))
    .replace(AMOUNT_PATTERN, "[redacted]")
    .replace(LONG_TOKEN_PATTERN, "[redacted]")
    .replace(LONG_DIGITS_PATTERN, "[redacted]")
    .slice(0, MAX_STRING);
}

function redactValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (typeof value !== "object") return redactString(String(value));
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ITEMS).map((item) => redactValue(item, depth + 1, seen));
  }
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, MAX_ITEMS)) {
    output[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redactValue(item, depth + 1, seen);
  }
  return output;
}

function truncateUtf8(value: string, maxBytes: number): string {
  if (Buffer.byteLength(value, "utf8") <= maxBytes) return value;
  let low = 0;
  let high = value.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (Buffer.byteLength(value.slice(0, mid), "utf8") <= maxBytes) low = mid;
    else high = mid - 1;
  }
  return value.slice(0, low);
}

/** Redacts emails, tokens, amounts and long digit runs, then caps at 2 KB. */
export function redactAuditDetail(detail: unknown): string {
  let serialized = "{}";
  try {
    const redacted = redactValue(detail ?? {}, 0, new WeakSet());
    serialized = JSON.stringify(redacted) ?? "{}";
  } catch {
    serialized = "{}";
  }
  if (Buffer.byteLength(serialized, "utf8") <= ADMIN_AUDIT_DETAIL_MAX_BYTES) return serialized;
  let preview = truncateUtf8(serialized, ADMIN_AUDIT_DETAIL_MAX_BYTES - 80);
  let capped = JSON.stringify({ truncated: true, preview });
  while (Buffer.byteLength(capped, "utf8") > ADMIN_AUDIT_DETAIL_MAX_BYTES && preview.length > 0) {
    preview = truncateUtf8(preview, Math.max(0, Math.floor(preview.length * 0.8)));
    capped = JSON.stringify({ truncated: true, preview });
  }
  return Buffer.byteLength(capped, "utf8") <= ADMIN_AUDIT_DETAIL_MAX_BYTES
    ? capped
    : JSON.stringify({ truncated: true });
}

export type RecordAdminAuditInput = {
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  detail?: unknown;
  ip?: string | null;
  now?: Date;
};

/** Appends one audit row. There is intentionally no update or delete helper. */
export function recordAdminAudit(input: RecordAdminAuditInput): AdminAuditRow {
  const row: AdminAuditRow = {
    id: crypto.randomUUID(),
    actorId: input.actorId,
    action: input.action.trim().slice(0, 120),
    targetType: input.targetType.trim().slice(0, 80),
    targetId: input.targetId?.trim().slice(0, 200) || null,
    detailJson: redactAuditDetail(input.detail),
    ipTrunc: truncateIp(input.ip),
    createdAt: input.now ?? new Date(),
  };
  systemDb.insert(adminAudit).values(row).run();
  return row;
}

export type AdminAuditQuery = {
  action?: string;
  target?: string;
  date?: string;
  cursor?: string | null;
  limit?: number;
};

export type AdminAuditPage = {
  rows: AdminAuditRow[];
  nextCursor: string | null;
};

function searchTerm(value: string | undefined): string {
  return (value ?? "").replace(/[%_]/g, "").trim().slice(0, 120);
}

function dayRangeIst(date: string | undefined): { start: Date; end: Date } | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [year, month, day] = date.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const start = new Date(`${date}T00:00:00+05:30`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

function parseCursor(cursor: string | null | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  const separator = cursor.indexOf("_");
  if (separator <= 0) return null;
  const ms = Number(cursor.slice(0, separator));
  const id = cursor.slice(separator + 1);
  if (!Number.isSafeInteger(ms) || ms <= 0 || !id) return null;
  return { createdAt: new Date(ms), id };
}

export function encodeAuditCursor(row: Pick<AdminAuditRow, "id" | "createdAt">): string {
  return `${row.createdAt.getTime()}_${row.id}`;
}

/** Searches the audit log, 50 rows per page with a stable cursor. */
export function queryAdminAudit(query: AdminAuditQuery = {}): AdminAuditPage {
  const limit = Math.min(
    Math.max(Math.trunc(query.limit ?? ADMIN_AUDIT_PAGE_SIZE), 1),
    ADMIN_AUDIT_PAGE_SIZE,
  );
  const filters: SQL[] = [];

  const actionTerm = searchTerm(query.action);
  if (actionTerm) filters.push(like(adminAudit.action, `%${actionTerm}%`));

  const targetTerm = searchTerm(query.target);
  if (targetTerm) {
    filters.push(
      or(
        like(adminAudit.targetType, `%${targetTerm}%`),
        like(adminAudit.targetId, `%${targetTerm}%`),
      )!,
    );
  }

  const range = dayRangeIst(query.date);
  if (range) {
    filters.push(gte(adminAudit.createdAt, range.start), lt(adminAudit.createdAt, range.end));
  }

  const cursor = parseCursor(query.cursor);
  if (cursor) {
    filters.push(
      or(
        lt(adminAudit.createdAt, cursor.createdAt),
        and(eq(adminAudit.createdAt, cursor.createdAt), lt(adminAudit.id, cursor.id)),
      )!,
    );
  }

  const rows = systemDb
    .select()
    .from(adminAudit)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(adminAudit.createdAt), desc(adminAudit.id))
    .limit(limit + 1)
    .all();

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  return {
    rows: pageRows,
    nextCursor: hasMore ? encodeAuditCursor(pageRows[pageRows.length - 1]) : null,
  };
}
