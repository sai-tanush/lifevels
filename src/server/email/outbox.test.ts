import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EmailSendError } from "./providers/types";
import { sampleVariables } from "./samples";
import type { NewEmailOutboxRow } from "@/server/system/schema";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-email-outbox-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type OutboxModule = typeof import("./outbox");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type ProviderModule = typeof import("./providers/types");

let outbox: OutboxModule;
let schema: SchemaModule;
let client: ClientModule;
let providerTypes: ProviderModule;

beforeAll(async () => {
  const { runSystemMigrations } = await import("@/server/system/migrate");
  runSystemMigrations();
  outbox = await import("./outbox");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  providerTypes = await import("./providers/types");
});

beforeEach(() => {
  client.systemDb.delete(schema.emailOutbox).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const verifyVariables = {
  ...sampleVariables("verify_email"),
  verifyUrl: "https://planvell.example.com/auth/verify-email?token=one-time-secret",
};

function insertRow(overrides: Partial<NewEmailOutboxRow> = {}): string {
  const id = randomUUID();
  const now = new Date();
  client.systemDb
    .insert(schema.emailOutbox)
    .values({
      id,
      toEmail: "jane@example.com",
      template: "verify_email",
      variablesJson: JSON.stringify(verifyVariables),
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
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

function fakeProvider(sendImpl: (mail: unknown) => Promise<{ messageId?: string }>) {
  return { name: "fake", send: sendImpl };
}

describe("enqueueEmail", () => {
  it("writes a pending row and returns immediately", async () => {
    const result = await outbox.enqueueEmail({
      to: "Jane@Example.com",
      template: "verify_email",
      variables: verifyVariables,
      userId: "user-1",
    });
    expect(result.queued).toBe(true);
    expect(result.id).toBeTruthy();
    const row = schema.emailOutbox;
    const stored = client.systemDb.select().from(row).get();
    expect(stored).toMatchObject({
      id: result.id,
      toEmail: "jane@example.com",
      template: "verify_email",
      status: "pending",
      attempts: 0,
      userId: "user-1",
    });
    expect(JSON.parse(stored?.variablesJson ?? "{}")).toEqual(verifyVariables);
  });

  it("throws TypeError for a missing declared variable", async () => {
    const variables: Record<string, string | number> = { ...verifyVariables };
    delete variables.expiresInHours;
    await expect(
      outbox.enqueueEmail({ to: "jane@example.com", template: "verify_email", variables }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      outbox.enqueueEmail({
        to: "jane@example.com",
        template: "verify_email",
        variables: { ...verifyVariables, verifyUrl: "javascript:alert(1)" },
      }),
    ).rejects.toBeInstanceOf(TypeError);
  });

  it("silently drops after 5 mails per recipient and template per hour", async () => {
    for (let i = 0; i < 5; i += 1) {
      const result = await outbox.enqueueEmail({
        to: "rate@example.com",
        template: "verify_email",
        variables: verifyVariables,
      });
      expect(result.queued).toBe(true);
    }
    const suppressed = await outbox.enqueueEmail({
      to: "RATE@example.com",
      template: "verify_email",
      variables: verifyVariables,
    });
    expect(suppressed.queued).toBe(false);
    expect(client.systemDb.select().from(schema.emailOutbox).all()).toHaveLength(5);

    const otherTemplate = await outbox.enqueueEmail({
      to: "rate@example.com",
      template: "welcome",
      variables: sampleVariables("welcome"),
    });
    expect(otherTemplate.queued).toBe(true);
    const otherRecipient = await outbox.enqueueEmail({
      to: "other@example.com",
      template: "verify_email",
      variables: verifyVariables,
    });
    expect(otherRecipient.queued).toBe(true);
  });

  it("does not count rows older than an hour against the rate limit", async () => {
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    for (let i = 0; i < 5; i += 1) {
      insertRow({ toEmail: "old@example.com", createdAt: old, status: "sent", nextAttemptAt: old });
    }
    const result = await outbox.enqueueEmail({
      to: "old@example.com",
      template: "verify_email",
      variables: verifyVariables,
    });
    expect(result.queued).toBe(true);
  });
});

describe("processEmailOutboxAt", () => {
  it("sends due rows, records the provider id and wipes variables", async () => {
    const id = insertRow();
    const sent: unknown[] = [];
    const result = await outbox.processEmailOutboxAt(
      new Date(),
      fakeProvider(async (mail) => {
        sent.push(mail);
        return { messageId: "provider-1" };
      }),
    );
    expect(result).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    const row = getRow(id);
    expect(row?.status).toBe("sent");
    expect(row?.sentAt).toBeInstanceOf(Date);
    expect(row?.providerMessageId).toBe("provider-1");
    expect(row?.variablesJson).toBe("{}");
    expect(row?.lastError).toBeNull();
  });

  it("claims rows exclusively so overlapping runs do not double-send", async () => {
    insertRow({ toEmail: "one@example.com" });
    insertRow({ toEmail: "two@example.com" });
    let sends = 0;
    const provider = fakeProvider(async () => {
      sends += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return {};
    });
    const now = new Date();
    const [first, second] = await Promise.all([
      outbox.processEmailOutboxAt(now, provider),
      outbox.processEmailOutboxAt(now, provider),
    ]);
    expect(sends).toBe(2);
    expect(first.sent + second.sent).toBe(2);
    const rows = client.systemDb.select().from(schema.emailOutbox).all();
    expect(rows.every((row) => row.status === "sent")).toBe(true);
  });

  it("returns rows stuck in sending for over 10 minutes to pending", async () => {
    const now = new Date();
    const id = insertRow({
      status: "sending",
      attempts: 1,
      nextAttemptAt: new Date(now.getTime() - 11 * 60 * 1000),
    });
    const recent = insertRow({
      status: "sending",
      attempts: 1,
      nextAttemptAt: new Date(now.getTime() + 5 * 60 * 1000),
    });
    let sends = 0;
    const result = await outbox.processEmailOutboxAt(
      now,
      fakeProvider(async () => {
        sends += 1;
        return {};
      }),
    );
    expect(result.sent).toBe(1);
    expect(sends).toBe(1);
    expect(getRow(id)?.status).toBe("sent");
    expect(getRow(recent)?.status).toBe("sending");
  });

  it("backs off 1m, 5m, 30m, 2h and marks dead after 5 attempts", async () => {
    const id = insertRow();
    const provider = fakeProvider(async () => {
      throw new EmailSendError("temporary failure", { retryable: true });
    });
    const expectedDelays = [60_000, 300_000, 1_800_000, 7_200_000];
    let now = new Date();
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const result = await outbox.processEmailOutboxAt(now, provider);
      expect(result).toEqual({ sent: 0, failed: 1 });
      const row = getRow(id);
      expect(row?.status).toBe("pending");
      expect(row?.attempts).toBe(attempt);
      expect(row?.lastError).toBe("temporary failure");
      expect((row?.nextAttemptAt.getTime() ?? 0) - now.getTime()).toBe(expectedDelays[attempt - 1]);
      now = new Date(row?.nextAttemptAt ?? now);
    }
    await outbox.processEmailOutboxAt(now, provider);
    const dead = getRow(id);
    expect(dead?.status).toBe("dead");
    expect(dead?.attempts).toBe(5);
    expect(dead?.variablesJson).toBe("{}");
  });

  it("marks a non-retryable failure dead on the first attempt and truncates last_error", async () => {
    const id = insertRow();
    const longMessage = "bad template".repeat(60);
    const result = await outbox.processEmailOutboxAt(
      new Date(),
      fakeProvider(async () => {
        throw new EmailSendError(longMessage, { retryable: false, status: 400 });
      }),
    );
    expect(result).toEqual({ sent: 0, failed: 1 });
    const row = getRow(id);
    expect(row?.status).toBe("dead");
    expect(row?.attempts).toBe(1);
    expect((row?.lastError ?? "").length).toBeLessThanOrEqual(300);
    expect(row?.lastError?.slice(0, 11)).toBe("bad templat");
  });

  it("purges rows older than 14 days and keeps newer ones", async () => {
    const now = new Date();
    const old = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    const fresh = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
    const oldId = insertRow({ status: "sent", createdAt: old, nextAttemptAt: old });
    const freshId = insertRow({ status: "sent", createdAt: fresh, nextAttemptAt: fresh });
    const result = await outbox.processEmailOutboxAt(
      now,
      fakeProvider(async () => ({})),
    );
    expect(result).toEqual({ sent: 0, failed: 0 });
    expect(getRow(oldId)).toBeUndefined();
    expect(getRow(freshId)).toBeDefined();
  });

  it("handles a template whose variables are no longer readable", async () => {
    const id = insertRow({ variablesJson: "not json" });
    const result = await outbox.processEmailOutboxAt(
      new Date(),
      fakeProvider(async () => ({})),
    );
    expect(result.failed).toBe(1);
    const row = getRow(id);
    expect(row?.status).toBe("dead");
    expect(row?.lastError).toMatch(/unreadable/i);
  });
});

describe("outbox exports", () => {
  it("exposes the retry constants", () => {
    expect(outbox.OUTBOX_MAX_ATTEMPTS).toBe(5);
    expect(outbox.OUTBOX_RETRY_DELAYS_MS).toEqual([
      60_000, 300_000, 1_800_000, 7_200_000, 43_200_000,
    ]);
    expect(providerTypes.EmailSendError).toBeDefined();
  });
});
