import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-system-email-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type EmailModule = typeof import("./email");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let email: EmailModule;
let schema: SchemaModule;
let client: ClientModule;

const BASE = new Date("2026-12-23T10:00:00Z");

function insertRow(overrides: Partial<typeof schema.emailOutbox.$inferInsert> = {}): string {
  const id = overrides.id ?? randomUUID();
  client.systemDb
    .insert(schema.emailOutbox)
    .values({
      id,
      toEmail: "jane@example.com",
      template: "welcome",
      variablesJson: JSON.stringify({ name: "Private Marker", appUrl: "https://example.com" }),
      status: "pending",
      attempts: 0,
      nextAttemptAt: BASE,
      createdAt: BASE,
      ...overrides,
    })
    .run();
  return id;
}

function getRow(id: string) {
  return client.systemDb
    .select()
    .from(schema.emailOutbox)
    .where(eq(schema.emailOutbox.id, id))
    .get();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  email = await import("./email");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  client.systemDb.delete(schema.emailOutbox).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("getEmailOutboxOverview", () => {
  it("counts every status and lists recent failures with masked recipients and truncated errors", () => {
    insertRow({ status: "pending", createdAt: new Date(BASE.getTime() - 5000) });
    insertRow({ status: "pending", createdAt: new Date(BASE.getTime() - 4000) });
    insertRow({ status: "sending" });
    for (let index = 0; index < 3; index += 1) {
      insertRow({ status: "sent", sentAt: BASE, variablesJson: "{}" });
    }
    const longError = `Provider said ${"very long ".repeat(30)}\nsecret-marker-xyz`;
    insertRow({
      status: "dead",
      toEmail: "private.person@example.com",
      template: "verify_email",
      attempts: 5,
      lastError: longError,
      createdAt: new Date(BASE.getTime() + 3000),
      variablesJson: JSON.stringify({ verifyUrl: "https://example.com/verify?token=secret-token" }),
    });
    insertRow({
      status: "failed",
      toEmail: "old@example.com",
      template: "password_reset",
      attempts: 2,
      lastError: "Temporary failure",
      createdAt: new Date(BASE.getTime() + 1000),
    });

    const overview = email.getEmailOutboxOverview();
    expect(overview.counts).toEqual({
      pending: 2,
      sending: 1,
      sent: 3,
      failed: 1,
      dead: 1,
    });
    expect(overview.total).toBe(8);
    expect(overview.failures.map((row) => row.status)).toEqual(["dead", "failed"]);
    expect(overview.failures[0]).toMatchObject({
      maskedEmail: "p***@example.com",
      template: "verify_email",
      status: "dead",
      attempts: 5,
    });
    expect(overview.failures[0].error.length).toBe(email.OUTBOX_ERROR_PREVIEW_MAX);
    expect(overview.failures[0].error).not.toContain("\n");
    expect(overview.failures[0].error).not.toContain("secret-marker-xyz");
    expect(overview.failures[1]).toMatchObject({
      maskedEmail: "o***@example.com",
      template: "password_reset",
      error: "Temporary failure",
    });

    const serialized = JSON.stringify(overview);
    expect(serialized).not.toContain("private.person");
    expect(serialized).not.toContain("secret-token");
    expect(serialized).not.toContain("Private Marker");
    expect(serialized).not.toContain("secret-marker-xyz");
    expect(serialized).not.toContain("variablesJson");
  });

  it("returns zero counts and no failures when the outbox is empty", () => {
    const overview = email.getEmailOutboxOverview();
    expect(overview.counts).toEqual({ pending: 0, sending: 0, sent: 0, failed: 0, dead: 0 });
    expect(overview.failures).toEqual([]);
  });
});

describe("retryOutboxRow", () => {
  it("moves failed and dead rows to pending with a fresh retry budget", () => {
    const deadId = insertRow({ status: "dead", attempts: 5, lastError: "Gave up" });
    const failedId = insertRow({ status: "failed", attempts: 1, lastError: "Nope" });
    const now = new Date(BASE.getTime() + 60_000);

    expect(email.retryOutboxRow(deadId, now)).toEqual({ ok: true });
    expect(getRow(deadId)).toMatchObject({
      status: "pending",
      attempts: 0,
      lastError: null,
      nextAttemptAt: now,
    });
    expect(getRow(deadId)?.variablesJson).toContain("Private Marker");

    expect(email.retryOutboxRow(failedId, now)).toEqual({ ok: true });
    expect(getRow(failedId)).toMatchObject({
      status: "pending",
      attempts: 0,
      lastError: null,
      nextAttemptAt: now,
    });
  });

  it("refuses pending, sending, sent and missing rows without changing them", () => {
    const pendingId = insertRow({ status: "pending", attempts: 1, nextAttemptAt: BASE });
    const sendingId = insertRow({ status: "sending", attempts: 2, nextAttemptAt: BASE });
    const sentId = insertRow({ status: "sent", attempts: 1, nextAttemptAt: BASE, sentAt: BASE });
    const now = new Date(BASE.getTime() + 60_000);

    expect(email.retryOutboxRow(pendingId, now)).toEqual({ ok: false, reason: "not_retryable" });
    expect(email.retryOutboxRow(sendingId, now)).toEqual({ ok: false, reason: "not_retryable" });
    expect(email.retryOutboxRow(sentId, now)).toEqual({ ok: false, reason: "not_retryable" });
    expect(email.retryOutboxRow("missing-id", now)).toEqual({ ok: false, reason: "not_found" });
    expect(email.retryOutboxRow("   ", now)).toEqual({ ok: false, reason: "not_found" });

    expect(getRow(pendingId)).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: BASE });
    expect(getRow(sendingId)).toMatchObject({ status: "sending", attempts: 2 });
    expect(getRow(sentId)).toMatchObject({ status: "sent" });
  });
});
