import { and, count, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { systemDb } from "@/server/system/client";
import {
  appErrorHits,
  appErrors,
  type AppErrorRow,
  type AppErrorStatus,
} from "@/server/system/schema";
import { fingerprint, topStackFrame } from "./fingerprint";
import { redact } from "./redact";

export const ERROR_SOURCES = [
  "server_action",
  "route",
  "job",
  "email",
  "agent",
  "client",
] as const;
export type ErrorSource = (typeof ERROR_SOURCES)[number];

export const ERROR_SOURCE_LABELS: Record<ErrorSource, string> = {
  server_action: "Server action",
  route: "Route",
  job: "Job",
  email: "Email",
  agent: "Agent",
  client: "Client",
};

export const ERROR_HITS_CAP = 200;
export const ERROR_STORM_LIMIT = 50;
export const ERROR_STORM_WINDOW_MS = 60_000;
export const ERROR_MESSAGE_MAX = 2000;
export const ERROR_STACK_MAX = 8000;
export const ERROR_NAME_MAX = 120;
export const ERROR_ROUTE_MAX = 300;

type StormState = { bucket: number; fullWrites: number };
type GlobalWithStorm = typeof globalThis & { __planvellErrorStorm?: StormState };

const globalForErrors = globalThis as GlobalWithStorm;

function getStormState(): StormState {
  if (!globalForErrors.__planvellErrorStorm) {
    globalForErrors.__planvellErrorStorm = { bucket: -1, fullWrites: 0 };
  }
  return globalForErrors.__planvellErrorStorm;
}

/** Resets the per-minute full-write budget (tests and maintenance). */
export function resetErrorStormControl(): void {
  globalForErrors.__planvellErrorStorm = { bucket: -1, fullWrites: 0 };
}

function reserveFullWrite(nowMs: number): boolean {
  const state = getStormState();
  const bucket = Math.floor(nowMs / ERROR_STORM_WINDOW_MS);
  if (state.bucket !== bucket) {
    state.bucket = bucket;
    state.fullWrites = 0;
  }
  if (state.fullWrites >= ERROR_STORM_LIMIT) return false;
  state.fullWrites += 1;
  return true;
}

function describeError(error: unknown): { name: string; message: string; stack: string } {
  if (error instanceof Error) {
    return {
      name: error.name || "Error",
      message: error.message || "Unknown error",
      stack: error.stack ?? "",
    };
  }
  if (error && typeof error === "object") {
    const record = error as { name?: unknown; message?: unknown; stack?: unknown };
    const name = typeof record.name === "string" && record.name.trim() ? record.name : "Error";
    const message =
      typeof record.message === "string" && record.message
        ? record.message
        : String(record.message ?? error);
    const stack = typeof record.stack === "string" ? record.stack : "";
    return { name, message: message || "Unknown error", stack };
  }
  return {
    name: "Error",
    message: error === undefined || error === null ? "Unknown error" : String(error),
    stack: "",
  };
}

function cleanRoute(route: string | null | undefined): string {
  const raw = (route ?? "").trim();
  if (!raw) return "";
  return raw.split(/[?#]/, 1)[0]?.slice(0, ERROR_ROUTE_MAX) ?? "";
}

export type RecordErrorInput = {
  source: ErrorSource;
  error: unknown;
  userId?: string | null;
  route?: string | null;
  now?: Date;
};

export type RecordErrorMode = "full" | "count" | "dropped" | "invalid";

export type RecordErrorResult = {
  ok: boolean;
  recorded: boolean;
  mode: RecordErrorMode;
  fingerprint: string;
  errorId: string | null;
};

function failResult(fp: string, mode: RecordErrorMode): RecordErrorResult {
  return { ok: false, recorded: false, mode, fingerprint: fp, errorId: null };
}

/**
 * Groups and stores one redacted error, its capped occurrence hits and
 * affected users. The first 50 full writes in a global minute are persisted
 * normally; after that known errors only increment their count and unknown
 * ones are dropped. Never throws.
 */
export function recordError(input: RecordErrorInput): RecordErrorResult {
  let fp = "";
  try {
    if (!input || typeof input !== "object") return failResult("", "invalid");
    if (!(ERROR_SOURCES as readonly string[]).includes(input.source)) {
      return failResult("", "invalid");
    }

    const source = input.source as ErrorSource;
    const raw = describeError(input.error);
    const route = cleanRoute(input.route);
    const now = input.now instanceof Date ? input.now : new Date(input.now ?? Date.now());
    const userId =
      typeof input.userId === "string" && input.userId.trim()
        ? input.userId.trim().slice(0, 200)
        : null;

    const topFrame = topStackFrame(raw.stack) || route;
    fp = fingerprint(source, raw.name, raw.message, topFrame);

    const redactedName = (redact(raw.name).slice(0, ERROR_NAME_MAX) || "Error").trim();
    const redactedMessage =
      redact(raw.message).slice(0, ERROR_MESSAGE_MAX) || "Unknown error";
    const routeLine = route ? `Route: ${redact(route)}` : "";
    const redactedStack = [routeLine, redact(raw.stack)]
      .filter(Boolean)
      .join("\n")
      .slice(0, ERROR_STACK_MAX);

    const existing = systemDb
      .select()
      .from(appErrors)
      .where(eq(appErrors.fingerprint, fp))
      .get();

    if (!existing) {
      if (!reserveFullWrite(now.getTime())) {
        return { ok: true, recorded: false, mode: "dropped", fingerprint: fp, errorId: null };
      }
      const errorId = crypto.randomUUID();
      systemDb.transaction((tx) => {
        tx.insert(appErrors)
          .values({
            id: errorId,
            fingerprint: fp,
            source,
            name: redactedName,
            messageRedacted: redactedMessage,
            stackRedacted: redactedStack,
            count: 1,
            firstSeen: now,
            lastSeen: now,
            affectedUsers: userId ? 1 : 0,
            status: "open",
            resolvedAt: null,
          })
          .run();
        tx.insert(appErrorHits)
          .values({
            id: crypto.randomUUID(),
            errorId,
            userId,
            at: now,
          })
          .run();
      });
      return { ok: true, recorded: true, mode: "full", fingerprint: fp, errorId };
    }

    if (!reserveFullWrite(now.getTime())) {
      const set =
        existing.status === "resolved"
          ? { count: sql`${appErrors.count} + 1`, status: "open" as AppErrorStatus }
          : { count: sql`${appErrors.count} + 1` };
      systemDb.update(appErrors).set(set).where(eq(appErrors.id, existing.id)).run();
      return {
        ok: true,
        recorded: true,
        mode: "count",
        fingerprint: fp,
        errorId: existing.id,
      };
    }

    let newAffectedUser = false;
    systemDb.transaction((tx) => {
      const hitCount =
        tx
          .select({ value: count() })
          .from(appErrorHits)
          .where(eq(appErrorHits.errorId, existing.id))
          .get()?.value ?? 0;

      if (hitCount < ERROR_HITS_CAP) {
        if (userId) {
          const alreadySeen = tx
            .select({ id: appErrorHits.id })
            .from(appErrorHits)
            .where(
              and(eq(appErrorHits.errorId, existing.id), eq(appErrorHits.userId, userId)),
            )
            .get();
          newAffectedUser = !alreadySeen;
        }
        tx.insert(appErrorHits)
          .values({
            id: crypto.randomUUID(),
            errorId: existing.id,
            userId,
            at: now,
          })
          .run();
      }

      const reopened = existing.status === "resolved";
      tx.update(appErrors)
        .set({
          name: redactedName,
          messageRedacted: redactedMessage,
          stackRedacted: redactedStack,
          count: sql`${appErrors.count} + 1`,
          lastSeen: now,
          status: reopened ? "open" : existing.status,
          // Keep the last resolved timestamp when a resolved error recurs so
          // the UI can mark it as regressed.
          resolvedAt: existing.resolvedAt,
          ...(newAffectedUser
            ? { affectedUsers: sql`${appErrors.affectedUsers} + 1` }
            : {}),
        })
        .where(eq(appErrors.id, existing.id))
        .run();
    });

    return {
      ok: true,
      recorded: true,
      mode: "full",
      fingerprint: fp,
      errorId: existing.id,
    };
  } catch (error) {
    try {
      console.error(
        "[errors] failed to record error:",
        redact(error instanceof Error ? error.message : String(error)).slice(0, 300),
      );
    } catch {
      // never let logging break the caller
    }
    return failResult(fp, "invalid");
  }
}

/** A resolved error is regressed when it reopened but still carries its resolution time. */
export function isRegressed(row: Pick<AppErrorRow, "status" | "resolvedAt">): boolean {
  return row.status === "open" && row.resolvedAt !== null;
}

/** Deletes resolved errors (and their hits) resolved more than 30 days before `cutoff`. */
export function purgeResolvedErrorsBefore(cutoff: Date): number {
  const rows = systemDb
    .select({ id: appErrors.id })
    .from(appErrors)
    .where(
      and(
        eq(appErrors.status, "resolved"),
        or(
          lt(appErrors.resolvedAt, cutoff),
          and(isNull(appErrors.resolvedAt), lt(appErrors.lastSeen, cutoff)),
        ),
      ),
    )
    .all();
  if (rows.length === 0) return 0;
  const ids = rows.map((row) => row.id);
  let removed = 0;
  systemDb.transaction((tx) => {
    for (let index = 0; index < ids.length; index += 400) {
      const chunk = ids.slice(index, index + 400);
      tx.delete(appErrorHits).where(inArray(appErrorHits.errorId, chunk)).run();
      const result = tx.delete(appErrors).where(inArray(appErrors.id, chunk)).run();
      removed += result.changes;
    }
  });
  return removed;
}
