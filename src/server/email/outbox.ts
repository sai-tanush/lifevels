import { randomUUID } from "node:crypto";
import { and, asc, count, eq, gte, lte, lt, notLike } from "drizzle-orm";
import {
  ADMIN_DEMO_EMAIL_DOMAIN,
  ADMIN_DEMO_LEGACY_EMAIL_DOMAIN,
  ADMIN_DEMO_ROW_PREFIX,
  isAdminDemoEmail,
} from "@/lib/admin-demo";
import { captureServerError } from "@/server/admin/errors/capture";
import { systemDb } from "@/server/system/client";
import { emailOutbox, type EmailOutboxRow } from "@/server/system/schema";
import { maskEmail } from "./mask";
import { EmailSendError, getActiveEmailProvider } from "./providers";
import type { EmailProvider } from "./providers";
import { renderEmail } from "./render";
import {
  isEmailTemplate,
  type EmailMessage,
  type EmailTemplate,
  type EmailVariables,
} from "./types";
import { validateEmailMessage } from "./validation";

export const OUTBOX_MAX_ATTEMPTS = 5;
export const OUTBOX_RETRY_DELAYS_MS = [
  60_000, // 1 min
  300_000, // 5 min
  1_800_000, // 30 min
  7_200_000, // 2 h
  43_200_000, // 12 h
] as const;
export const OUTBOX_STUCK_SENDING_MS = 10 * 60 * 1000;
export const OUTBOX_PURGE_AGE_MS = 14 * 24 * 60 * 60 * 1000;
export const OUTBOX_RATE_LIMIT = 5;
export const OUTBOX_RATE_WINDOW_MS = 60 * 60 * 1000;
export const OUTBOX_LAST_ERROR_MAX = 300;
const OUTBOX_BATCH_SIZE = 25;

export type OutboxResult = { sent: number; failed: number };

function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/\s+/g, " ").trim().slice(0, OUTBOX_LAST_ERROR_MAX);
}

function isTestRuntime(): boolean {
  return process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
}

export async function enqueueEmail(msg: EmailMessage): Promise<{ id: string; queued: boolean }> {
  const { to, variables } = validateEmailMessage(msg);
  if (isAdminDemoEmail(to)) return { id: randomUUID(), queued: false };
  const now = new Date();
  const windowStart = new Date(now.getTime() - OUTBOX_RATE_WINDOW_MS);
  const recent =
    systemDb
      .select({ value: count() })
      .from(emailOutbox)
      .where(
        and(
          eq(emailOutbox.toEmail, to),
          eq(emailOutbox.template, msg.template),
          gte(emailOutbox.createdAt, windowStart),
          lte(emailOutbox.createdAt, now),
        ),
      )
      .get()?.value ?? 0;

  if (recent >= OUTBOX_RATE_LIMIT) {
    console.warn(
      `[email] rate limited ${msg.template} for ${maskEmail(to)} (${OUTBOX_RATE_LIMIT}/hour).`,
    );
    return { id: randomUUID(), queued: false };
  }

  const id = randomUUID();
  systemDb
    .insert(emailOutbox)
    .values({
      id,
      toEmail: to,
      template: msg.template,
      variablesJson: JSON.stringify(variables),
      userId: msg.userId ?? null,
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
    })
    .run();

  if (!isTestRuntime()) {
    setImmediate(() => {
      void processEmailOutbox().catch((error) => {
        console.error("[email] immediate outbox run failed:", safeErrorMessage(error));
      });
    });
  }

  return { id, queued: true };
}

function resetStuckSending(now: Date): void {
  systemDb
    .update(emailOutbox)
    .set({ status: "pending", nextAttemptAt: now })
    .where(and(eq(emailOutbox.status, "sending"), lte(emailOutbox.nextAttemptAt, now)))
    .run();
}

function purgeOldRows(now: Date): void {
  const cutoff = new Date(now.getTime() - OUTBOX_PURGE_AGE_MS);
  systemDb.delete(emailOutbox).where(lt(emailOutbox.createdAt, cutoff)).run();
}

function claimDueRows(now: Date): EmailOutboxRow[] {
  const leaseUntil = new Date(now.getTime() + OUTBOX_STUCK_SENDING_MS);
  return systemDb.transaction((tx) => {
    const due = tx
      .select()
      .from(emailOutbox)
      .where(
        and(
          eq(emailOutbox.status, "pending"),
          lte(emailOutbox.nextAttemptAt, now),
          notLike(emailOutbox.id, `${ADMIN_DEMO_ROW_PREFIX}%`),
          notLike(emailOutbox.toEmail, `%@${ADMIN_DEMO_EMAIL_DOMAIN}`),
          notLike(emailOutbox.toEmail, `%@${ADMIN_DEMO_LEGACY_EMAIL_DOMAIN}`),
        ),
      )
      .orderBy(asc(emailOutbox.createdAt))
      .limit(OUTBOX_BATCH_SIZE)
      .all();
    const claimed: EmailOutboxRow[] = [];
    for (const row of due) {
      const update = tx
        .update(emailOutbox)
        .set({
          status: "sending",
          attempts: row.attempts + 1,
          nextAttemptAt: leaseUntil,
        })
        .where(and(eq(emailOutbox.id, row.id), eq(emailOutbox.status, "pending")))
        .run();
      if (update.changes === 1) {
        claimed.push({
          ...row,
          status: "sending",
          attempts: row.attempts + 1,
          nextAttemptAt: leaseUntil,
        });
      }
    }
    return claimed;
  });
}

function markSent(row: EmailOutboxRow, now: Date, providerMessageId: string | null): void {
  systemDb
    .update(emailOutbox)
    .set({
      status: "sent",
      sentAt: now,
      variablesJson: "{}",
      providerMessageId,
      lastError: null,
      nextAttemptAt: now,
    })
    .where(eq(emailOutbox.id, row.id))
    .run();
}

function markFailedAttempt(row: EmailOutboxRow, now: Date, error: unknown): void {
  const retryable = error instanceof EmailSendError ? error.retryable : false;
  const message = safeErrorMessage(error);
  const maxedOut = !retryable || row.attempts >= OUTBOX_MAX_ATTEMPTS;
  if (maxedOut) {
    systemDb
      .update(emailOutbox)
      .set({
        status: "dead",
        lastError: message,
        nextAttemptAt: now,
        // Single-use links should not linger once a row can never send.
        variablesJson: "{}",
      })
      .where(eq(emailOutbox.id, row.id))
      .run();
    captureServerError(error, {
      source: "email",
      userId: row.userId,
      route: row.template,
    });
    return;
  }
  const index = Math.min(row.attempts - 1, OUTBOX_RETRY_DELAYS_MS.length - 1);
  const delay = OUTBOX_RETRY_DELAYS_MS[Math.max(0, index)];
  systemDb
    .update(emailOutbox)
    .set({
      status: "pending",
      lastError: message,
      nextAttemptAt: new Date(now.getTime() + delay),
    })
    .where(eq(emailOutbox.id, row.id))
    .run();
}

async function sendClaimedRow(
  provider: EmailProvider,
  row: EmailOutboxRow,
  now: Date,
): Promise<boolean> {
  try {
    const template = row.template as EmailTemplate;
    if (!isEmailTemplate(template)) {
      throw new EmailSendError(`Unknown email template "${row.template}".`, { retryable: false });
    }
    let variables: EmailVariables;
    try {
      const parsed: unknown = JSON.parse(row.variablesJson || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("variables_json is not an object");
      }
      variables = parsed as EmailVariables;
    } catch {
      throw new EmailSendError("Stored email variables are unreadable.", { retryable: false });
    }
    const rendered = renderEmail(template, variables);
    const result = await provider.send({
      to: row.toEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      template,
      variables,
    });
    markSent(row, now, result.messageId ?? null);
    return true;
  } catch (error) {
    markFailedAttempt(row, now, error);
    return false;
  }
}

export async function processEmailOutboxAt(
  now: Date,
  provider: EmailProvider | null = getActiveEmailProvider(),
): Promise<OutboxResult> {
  resetStuckSending(now);
  purgeOldRows(now);
  if (!provider) return { sent: 0, failed: 0 };
  const rows = claimDueRows(now);
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    const ok = await sendClaimedRow(provider, row, now);
    if (ok) sent += 1;
    else failed += 1;
  }
  return { sent, failed };
}

export async function processEmailOutbox(): Promise<OutboxResult> {
  return processEmailOutboxAt(new Date());
}
