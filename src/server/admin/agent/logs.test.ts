import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-agent-logs-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type LogsModule = typeof import("./logs");
type RecordModule = typeof import("./record");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");

let logs: LogsModule;
let record: RecordModule;
let client: ClientModule;
let schema: SchemaModule;

const NOW = new Date("2027-06-01T10:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  logs = await import("./logs");
  record = await import("./record");
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
});

beforeEach(() => {
  client.systemSqlite.exec("DELETE FROM agent_runs");
  client.systemSqlite.exec("DELETE FROM users");
  client.systemDb
    .insert(schema.users)
    .values([
      {
        id: "u1",
        email: "alice@example.com",
        name: "Alice",
        dbPath: path.join(tmpDir, "u1.db"),
        role: "member",
        status: "active",
      },
      {
        id: "u2",
        email: "bob@example.com",
        name: null,
        dbPath: path.join(tmpDir, "u2.db"),
        role: "member",
        status: "active",
      },
    ])
    .run();
});

afterAll(() => {
  try {
    client.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function seedRuns() {
  record.recordAgentRun({
    userId: "u1",
    provider: "anthropic",
    model: "claude-test",
    status: "ok",
    latencyMs: 100,
    toolNames: ["list_tasks"],
    tokensIn: 10,
    tokensOut: 5,
    autoApplied: 2,
    proposalsCreated: 5,
    proposalsConfirmed: 3,
    proposalsRejected: 1,
    proposalsUndone: 1,
    dailyCap: 50,
    callsToday: 4,
    now: new Date(NOW.getTime() - 3 * HOUR_MS),
  });
  record.recordAgentRun({
    userId: "u1",
    provider: "anthropic",
    model: "claude-test",
    status: "error",
    errorCode: "rate_limited",
    latencyMs: 300,
    tokensIn: 20,
    tokensOut: 10,
    autoApplied: 2,
    proposalsCreated: 5,
    proposalsConfirmed: 3,
    proposalsRejected: 1,
    proposalsUndone: 1,
    dailyCap: 50,
    callsToday: 4,
    now: new Date(NOW.getTime() - 2 * HOUR_MS),
  });
  record.recordAgentRun({
    userId: "u2",
    provider: "openai",
    model: "gpt-test",
    status: "capped",
    errorCode: "daily_cap",
    latencyMs: 500,
    tokensIn: 0,
    tokensOut: 0,
    dailyCap: 10,
    callsToday: 10,
    now: new Date(NOW.getTime() - HOUR_MS),
  });
  record.recordAgentRun({
    userId: "u2",
    provider: "openai",
    model: "gpt-test",
    status: "refused",
    errorCode: "plausibility_ask",
    latencyMs: 200,
    toolNames: ["add_task"],
    toolFailures: ["add_task"],
    guardHits: ["plausibility_ask"],
    dailyCap: 10,
    callsToday: 10,
    now: new Date(NOW.getTime() - 30 * 60 * 1000),
  });
  record.recordAgentRun({
    userId: "u1",
    provider: "anthropic",
    model: "claude-old",
    status: "error",
    errorCode: "timeout",
    latencyMs: 1000,
    now: new Date(NOW.getTime() - 30 * HOUR_MS),
  });
}

describe("agent logs queries", () => {
  it("summarises 24 h runs, error rate, latency, capped users and proposal snapshot", () => {
    seedRuns();
    const summary = logs.getAgentLogsSummary(NOW);
    expect(summary.runs24h).toBe(4);
    expect(summary.errors24h).toBe(1);
    expect(summary.refused24h).toBe(1);
    expect(summary.capped24h).toBe(1);
    expect(summary.errorRate).toBeCloseTo(0.25, 5);
    expect(summary.p50Latency).toBe(200);
    expect(summary.p95Latency).toBe(500);
    expect(summary.cappedUsers).toBe(1);
    expect(summary.autoApplied).toBe(2);
    expect(summary.confirmed).toBe(3);
    expect(summary.rejected).toBe(1);
    expect(summary.undone).toBe(1);
    expect(summary.proposalsCreated).toBe(5);
  });

  it("filters runs and paginates with a stable cursor", () => {
    seedRuns();
    expect(logs.queryAgentRuns({ range: "24h" }, NOW).rows).toHaveLength(4);
    expect(logs.queryAgentRuns({ range: "24h", user: "u2" }, NOW).rows).toHaveLength(2);
    expect(logs.queryAgentRuns({ range: "24h", provider: "openai" }, NOW).rows).toHaveLength(2);
    expect(logs.queryAgentRuns({ range: "24h", model: "claude-test" }, NOW).rows).toHaveLength(2);
    expect(logs.queryAgentRuns({ range: "24h", status: "error" }, NOW).rows).toHaveLength(1);
    expect(
      logs.queryAgentRuns({ range: "24h", errorCode: "plausibility_ask" }, NOW).rows,
    ).toHaveLength(1);
    expect(logs.queryAgentRuns({ range: "all" }, NOW).rows).toHaveLength(5);

    const first = logs.queryAgentRuns({ range: "24h", limit: 1 }, NOW);
    expect(first.rows).toHaveLength(1);
    expect(first.nextCursor).toBeTruthy();
    const second = logs.queryAgentRuns({ range: "24h", limit: 1, cursor: first.nextCursor }, NOW);
    expect(second.rows).toHaveLength(1);
    expect(second.rows[0].id).not.toBe(first.rows[0].id);
    expect(second.rows[0].createdAt <= first.rows[0].createdAt).toBe(true);

    const row = first.rows[0];
    expect(row.userLabel).toContain("b***@example.com");
    expect(row.toolNames).toEqual(["add_task"]);
    expect(row.guardHits).toEqual(["plausibility_ask"]);
  });

  it("breaks runs down by error code, model, user, tool failures and guard hits", () => {
    seedRuns();
    const filters = { range: "24h" as const };

    const errors = logs.getAgentErrorBreakdown(filters, NOW);
    expect(errors).toEqual(
      expect.arrayContaining([
        { errorCode: "rate_limited", count: 1 },
        { errorCode: "daily_cap", count: 1 },
        { errorCode: "plausibility_ask", count: 1 },
      ]),
    );
    expect(errors.find((row) => row.errorCode === "timeout")).toBeUndefined();

    const models = logs.getAgentModelBreakdown(filters, NOW);
    const anthropic = models.find((row) => row.provider === "anthropic");
    expect(anthropic).toMatchObject({
      model: "claude-test",
      runs: 2,
      errors: 1,
      tokensIn: 30,
      tokensOut: 15,
    });

    const users = logs.getAgentUserBreakdown(filters, NOW);
    const alice = users.find((row) => row.userId === "u1");
    expect(alice).toMatchObject({
      runs: 2,
      runsToday: 2,
      errors: 1,
      callsToday: 4,
      dailyCap: 50,
      autoApplied: 2,
      confirmed: 3,
      rejected: 1,
      undone: 1,
    });
    expect(alice?.userLabel).toContain("Alice");
    const bob = users.find((row) => row.userId === "u2");
    expect(bob).toMatchObject({ callsToday: 10, dailyCap: 10, runs: 2 });

    expect(logs.getAgentToolFailureRanking(filters, NOW)).toEqual([
      { tool: "add_task", failures: 1, runs: 1 },
    ]);
    expect(logs.getAgentGuardHits(filters, NOW)).toEqual(
      expect.arrayContaining([
        { hit: "plausibility_ask", count: 1 },
        { hit: "money_cap", count: 0 },
      ]),
    );

    const options = logs.getAgentLogsFilterOptions();
    expect(options.providers).toEqual(["anthropic", "openai"]);
    expect(options.statuses).toEqual(expect.arrayContaining(["ok", "error", "refused", "capped"]));
    expect(options.errorCodes).toEqual(
      expect.arrayContaining(["rate_limited", "daily_cap", "plausibility_ask", "timeout"]),
    );
  });
});
