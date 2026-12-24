import { and, count, desc, eq, gte } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { systemDb } from "@/server/system/client";
import { jobRunsSystem, type JobRunSystemRow } from "@/server/system/schema";
import { redact } from "../errors/redact";

export const JOB_MESSAGE_MAX_LENGTH = 500;

const JWT_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const EMAIL_PATTERN = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/g;
const LONG_TOKEN_PATTERN = /\b[A-Za-z0-9_-]{24,}\b/g;
const LONG_DIGITS_PATTERN = /\b\d{6,}\b/g;

/** Collapses whitespace, masks emails, redacts tokens and long digit runs, then caps length. */
export function redactJobMessage(value: unknown): string {
  const text = typeof value === "string" ? value : value == null ? "" : String(value);
  return text
    .replace(JWT_PATTERN, "[redacted]")
    .replace(EMAIL_PATTERN, (match) => maskEmail(match))
    .replace(LONG_TOKEN_PATTERN, "[redacted]")
    .replace(LONG_DIGITS_PATTERN, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, JOB_MESSAGE_MAX_LENGTH);
}

export type SystemJobStatus = "running" | "success" | "error" | "skipped";

export function systemJobStatusForResult(result: unknown): "success" | "skipped" {
  const text = typeof result === "string" ? result.trim() : "";
  return /^skipped\b/i.test(text) ? "skipped" : "success";
}

export function recordSystemJobStarted(input: {
  id?: string;
  jobName: string;
  userId?: string | null;
  startedAt: Date;
}): string | null {
  try {
    const id = input.id ?? crypto.randomUUID();
    systemDb
      .insert(jobRunsSystem)
      .values({
        id,
        jobName: input.jobName,
        userId: input.userId ?? null,
        startedAt: input.startedAt,
        status: "running",
        messageRedacted: "",
      })
      .run();
    return id;
  } catch (error) {
    console.error(
      "[admin] failed to record system job start:",
      redact(error instanceof Error ? error.message : String(error)).slice(0, 300),
    );
    return null;
  }
}

export function recordSystemJobFinished(input: {
  id: string | null | undefined;
  status: Exclude<SystemJobStatus, "running">;
  finishedAt: Date;
  message?: unknown;
}): void {
  if (!input.id) return;
  try {
    systemDb
      .update(jobRunsSystem)
      .set({
        status: input.status,
        finishedAt: input.finishedAt,
        messageRedacted: redactJobMessage(input.message ?? ""),
      })
      .where(eq(jobRunsSystem.id, input.id))
      .run();
  } catch (error) {
    console.error(
      "[admin] failed to record system job finish:",
      redact(error instanceof Error ? error.message : String(error)).slice(0, 300),
    );
  }
}

export function getLatestSystemJobRun(jobName: string): JobRunSystemRow | null {
  return (
    systemDb
      .select()
      .from(jobRunsSystem)
      .where(eq(jobRunsSystem.jobName, jobName))
      .orderBy(desc(jobRunsSystem.startedAt), desc(jobRunsSystem.id))
      .limit(1)
      .get() ?? null
  );
}

export function countSystemJobFailuresSince(jobName: string, since: Date): number {
  return (
    systemDb
      .select({ value: count() })
      .from(jobRunsSystem)
      .where(
        and(
          eq(jobRunsSystem.jobName, jobName),
          eq(jobRunsSystem.status, "error"),
          gte(jobRunsSystem.startedAt, since),
        ),
      )
      .get()?.value ?? 0
  );
}

export function listRecentSystemJobRuns(jobName: string, limit = 5): JobRunSystemRow[] {
  return systemDb
    .select()
    .from(jobRunsSystem)
    .where(eq(jobRunsSystem.jobName, jobName))
    .orderBy(desc(jobRunsSystem.startedAt), desc(jobRunsSystem.id))
    .limit(Math.max(1, Math.min(limit, 50)))
    .all();
}
