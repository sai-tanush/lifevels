import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-agent-records-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RecordModule = typeof import("./record");
type RetentionModule = typeof import("../retention");
type ClientModule = typeof import("@/server/system/client");

let record: RecordModule;
let retention: RetentionModule;
let client: ClientModule;

const NOW = new Date("2027-06-01T10:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  record = await import("./record");
  retention = await import("../retention");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  client.systemSqlite.exec("DELETE FROM agent_runs");
  client.systemSqlite.exec("DELETE FROM system_settings");
  client.systemSqlite.exec("DELETE FROM login_events");
  client.systemSqlite.exec("DELETE FROM user_presence");
});

afterAll(() => {
  try {
    client.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("agent run recording", () => {
  it("gets its counter, failure and guard columns from the migrated schema", () => {
    const columns = (
      client.systemSqlite.prepare("PRAGMA table_info(agent_runs)").all() as Array<{
        name: string;
      }>
    ).map((column) => column.name);
    expect(columns).toEqual(
      expect.arrayContaining([
        "auto_applied_count",
        "proposals_created",
        "proposals_confirmed",
        "proposals_rejected",
        "proposals_undone",
        "tool_failures_json",
        "guard_hits_json",
        "daily_cap",
        "calls_today",
      ]),
    );
    const journal = client.systemSqlite
      .prepare("SELECT count(*) as n FROM __drizzle_migrations")
      .get() as { n: number };
    expect(journal.n).toBeGreaterThanOrEqual(8);
  });

  it("stores metadata counters only and never prompt, reply, args, results, URLs or keys", () => {
    const result = record.recordAgentRun({
      userId: "user-1",
      provider: "openai_compatible",
      model: "fake-model",
      status: "ok",
      errorCode: null,
      latencyMs: 321,
      toolNames: ["add_task", "add_task", "add_expense"],
      tokensIn: 12,
      tokensOut: 8,
      autoApplied: 2,
      proposalsCreated: 5,
      proposalsConfirmed: 3,
      proposalsRejected: 1,
      proposalsUndone: 1,
      toolFailures: ["add_expense"],
      guardHits: ["plausibility_ask"],
      dailyCap: 50,
      callsToday: 4,
      now: NOW,
      // Deliberately pass extra content fields; they must never be persisted.
      prompt: "secret prompt text",
      reply: "secret reply text",
      toolArgs: { title: "Secret task" },
      toolResult: { rows: ["secret result"] },
      baseUrl: "http://127.0.0.1:9999/v1",
      apiKey: "sk-secret-key-value",
    } as Parameters<RecordModule["recordAgentRun"]>[0] & Record<string, unknown>);
    expect(result).toBe(true);

    const rows = client.systemSqlite.prepare("SELECT * FROM agent_runs").all() as Array<
      Record<string, unknown>
    >;
    expect(rows).toHaveLength(1);
    const row = rows[0];
    const keys = Object.keys(row);
    expect(keys.sort()).toEqual(
      [
        "id",
        "user_id",
        "provider",
        "model",
        "status",
        "error_code",
        "latency_ms",
        "tool_names_json",
        "tokens_in",
        "tokens_out",
        "auto_applied",
        "created_at",
        "auto_applied_count",
        "proposals_created",
        "proposals_confirmed",
        "proposals_rejected",
        "proposals_undone",
        "tool_failures_json",
        "guard_hits_json",
        "daily_cap",
        "calls_today",
      ].sort(),
    );
    for (const forbidden of [
      "prompt",
      "reply",
      "tool_args",
      "tool_result",
      "base_url",
      "api_key",
      "toolArgs",
      "toolResult",
      "baseUrl",
      "apiKey",
    ]) {
      expect(keys).not.toContain(forbidden);
    }
    const serialized = JSON.stringify(row);
    expect(serialized).not.toContain("secret prompt");
    expect(serialized).not.toContain("secret reply");
    expect(serialized).not.toContain("Secret task");
    expect(serialized).not.toContain("secret result");
    expect(serialized).not.toContain("127.0.0.1:9999");
    expect(serialized).not.toContain("sk-secret-key-value");

    expect(row.user_id).toBe("user-1");
    expect(row.provider).toBe("openai_compatible");
    expect(row.model).toBe("fake-model");
    expect(row.status).toBe("ok");
    expect(row.latency_ms).toBe(321);
    expect(JSON.parse(String(row.tool_names_json))).toEqual(["add_task", "add_expense"]);
    expect(row.tokens_in).toBe(12);
    expect(row.tokens_out).toBe(8);
    expect(row.auto_applied).toBe(1);
    expect(row.auto_applied_count).toBe(2);
    expect(row.proposals_created).toBe(5);
    expect(row.proposals_confirmed).toBe(3);
    expect(row.proposals_rejected).toBe(1);
    expect(row.proposals_undone).toBe(1);
    expect(JSON.parse(String(row.tool_failures_json))).toEqual(["add_expense"]);
    expect(JSON.parse(String(row.guard_hits_json))).toEqual(["plausibility_ask"]);
    expect(row.daily_cap).toBe(50);
    expect(row.calls_today).toBe(4);
  });

  it("normalizes unknown statuses and never throws when the database write fails", () => {
    record.recordAgentRun({
      userId: "user-2",
      provider: "anthropic",
      status: "weird",
      now: NOW,
    });
    const status = client.systemSqlite
      .prepare("SELECT status FROM agent_runs WHERE user_id = ?")
      .get("user-2") as { status: string };
    expect(status.status).toBe("error");

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    client.systemSqlite.exec("ALTER TABLE agent_runs RENAME TO agent_runs_tmp");
    try {
      expect(
        record.recordAgentRun({
          userId: "user-3",
          provider: "anthropic",
          status: "ok",
          now: NOW,
        }),
      ).toBe(false);
      expect(
        record.recordAgentRun({
          userId: "",
          provider: "anthropic",
          status: "ok",
        }),
      ).toBe(false);
    } finally {
      client.systemSqlite.exec("ALTER TABLE agent_runs_tmp RENAME TO agent_runs");
      errorSpy.mockRestore();
    }
  });
});

describe("agent run retention", () => {
  it("extends daily retention with 90-day agent run purge", () => {
    record.recordAgentRun({
      userId: "old-user",
      provider: "anthropic",
      status: "ok",
      now: new Date(NOW.getTime() - 91 * DAY_MS),
    });
    record.recordAgentRun({
      userId: "edge-user",
      provider: "anthropic",
      status: "ok",
      now: new Date(NOW.getTime() - 90 * DAY_MS - 1000),
    });
    record.recordAgentRun({
      userId: "fresh-user",
      provider: "anthropic",
      status: "ok",
      now: new Date(NOW.getTime() - 89 * DAY_MS),
    });

    const result = retention.purgeAdminRetention(NOW);
    expect(retention.AGENT_RUN_RETENTION_DAYS).toBe(90);
    expect(result.agentRuns).toBe(2);
    const remaining = client.systemSqlite.prepare("SELECT user_id FROM agent_runs").all() as Array<{
      user_id: string;
    }>;
    expect(remaining.map((row) => row.user_id)).toEqual(["fresh-user"]);
  });
});
