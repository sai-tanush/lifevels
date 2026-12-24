import { and, count, desc, eq, inArray } from "drizzle-orm";
import { isAdminDemoRowId } from "@/lib/admin-demo";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import { emailOutbox, type EmailOutboxStatus } from "@/server/system/schema";

export const OUTBOX_ERROR_PREVIEW_MAX = 160;
export const OUTBOX_FAILURE_LIMIT = 20;

export const OUTBOX_STATUSES: readonly EmailOutboxStatus[] = [
  "pending",
  "sending",
  "sent",
  "failed",
  "dead",
] as const;

export type OutboxCounts = Record<EmailOutboxStatus, number>;

export type OutboxFailureRow = {
  id: string;
  maskedEmail: string;
  template: string;
  status: "failed" | "dead";
  attempts: number;
  error: string;
  createdAt: Date;
};

export type EmailOutboxOverview = {
  counts: OutboxCounts;
  total: number;
  failures: OutboxFailureRow[];
};

export function truncateOutboxError(raw: string | null | undefined): string {
  const text = (raw ?? "").replace(/\s+/g, " ").trim();
  return text.length > OUTBOX_ERROR_PREVIEW_MAX ? text.slice(0, OUTBOX_ERROR_PREVIEW_MAX) : text;
}

/** Status counts and recent failed/dead rows. Never reads variables_json. */
export function getEmailOutboxOverview(): EmailOutboxOverview {
  const counts: OutboxCounts = {
    pending: 0,
    sending: 0,
    sent: 0,
    failed: 0,
    dead: 0,
  };
  const grouped = systemDb
    .select({ status: emailOutbox.status, value: count() })
    .from(emailOutbox)
    .groupBy(emailOutbox.status)
    .all();
  for (const row of grouped) {
    if (row.status in counts) {
      counts[row.status] = row.value;
    }
  }
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  const rows = systemDb
    .select({
      id: emailOutbox.id,
      toEmail: emailOutbox.toEmail,
      template: emailOutbox.template,
      status: emailOutbox.status,
      attempts: emailOutbox.attempts,
      lastError: emailOutbox.lastError,
      createdAt: emailOutbox.createdAt,
    })
    .from(emailOutbox)
    .where(inArray(emailOutbox.status, ["failed", "dead"]))
    .orderBy(desc(emailOutbox.createdAt), desc(emailOutbox.id))
    .limit(OUTBOX_FAILURE_LIMIT)
    .all();

  const failures: OutboxFailureRow[] = rows
    .filter(
      (row): row is typeof row & { status: "failed" | "dead" } =>
        row.status === "failed" || row.status === "dead",
    )
    .map((row) => ({
      id: row.id,
      maskedEmail: maskEmail(row.toEmail),
      template: row.template,
      status: row.status,
      attempts: row.attempts,
      error: truncateOutboxError(row.lastError),
      createdAt: row.createdAt,
    }));

  return { counts, total, failures };
}

export type RetryOutboxResult = { ok: true } | { ok: false; reason: "not_found" | "not_retryable" };

/** Moves a failed/dead row back to pending with a fresh retry budget. */
export function retryOutboxRow(id: string, now: Date = new Date()): RetryOutboxResult {
  const rowId = id.trim();
  if (!rowId) return { ok: false, reason: "not_found" };
  if (isAdminDemoRowId(rowId)) return { ok: false, reason: "not_retryable" };
  const result = systemDb
    .update(emailOutbox)
    .set({
      status: "pending",
      attempts: 0,
      lastError: null,
      nextAttemptAt: now,
    })
    .where(and(eq(emailOutbox.id, rowId), inArray(emailOutbox.status, ["failed", "dead"])))
    .run();
  if (result.changes > 0) return { ok: true };
  const existing = systemDb
    .select({ id: emailOutbox.id })
    .from(emailOutbox)
    .where(eq(emailOutbox.id, rowId))
    .get();
  return existing ? { ok: false, reason: "not_retryable" } : { ok: false, reason: "not_found" };
}
