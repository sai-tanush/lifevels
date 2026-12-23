import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-agent-run-log-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "run-log-test-session-secret-0123456789abcdef";
process.env.AGENT_SECRET = "run-log-test-agent-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");
type LoopModule = typeof import("./loop");
type ModelModule = typeof import("./model-settings");
type RunLogModule = typeof import("./run-log");

let context: ContextModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
let loop: LoopModule;
let model: ModelModule;
let runLog: RunLogModule;

const USER = "run-log-test-user";
const KEY = "sk-run-log-secret-key-1234567890";

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  systemClient.systemDb
    .insert(systemSchema.users)
    .values({
      id: USER,
      email: "run-log@example.com",
      dbPath: path.join(process.env.USERS_DIR!, `${USER}.db`),
      role: "member",
      status: "active",
    })
    .run();
  loop = await import("./loop");
  model = await import("./model-settings");
  runLog = await import("./run-log");
});

beforeEach(async () => {
  context.openUserDb(USER).sqlite.exec("DELETE FROM agent_actions; DELETE FROM agent_messages;");
  systemClient.systemSqlite.exec("DELETE FROM agent_runs");
  await context.runWithUserDb(context.openUserDb(USER), () =>
    model.saveAgentModelSettings({
      provider: "anthropic",
      model: "claude-test",
      baseUrl: "",
      dailyCap: 50,
      enabled: true,
      apiKey: KEY,
    }),
  );
});

afterAll(() => {
  context.closeAllUserDbs();
  try {
    systemClient.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("agent run logging hooks", () => {
  it("never breaks the agent loop when run logging fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    systemClient.systemSqlite.exec("ALTER TABLE agent_runs RENAME TO agent_runs_tmp");
    try {
      const result = await context.runWithUserDb(context.openUserDb(USER), () =>
        loop.runAgentTurn({
          userText: "hello",
          conversationId: "conv-log-failure-1",
          userId: USER,
          provider: async () => ({
            text: "All set.",
            toolCalls: [],
            usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
          }),
        }),
      );
      expect(result).toMatchObject({ ok: true, text: "All set." });
    } finally {
      systemClient.systemSqlite.exec("ALTER TABLE agent_runs_tmp RENAME TO agent_runs");
      errorSpy.mockRestore();
    }
  });

  it("writes metadata when logging recovers and ignores missing users", async () => {
    await runLog.logAgentRunSafely({
      userId: null,
      provider: "system",
      status: "ok",
      latencyMs: 1,
    });
    expect(systemClient.systemSqlite.prepare("SELECT count(*) as n FROM agent_runs").get()).toEqual(
      { n: 0 },
    );

    await runLog.logAgentRunSafely({
      userId: USER,
      provider: "anthropic",
      model: "claude-test",
      status: "ok",
      latencyMs: 42,
      toolNames: ["list_tasks"],
      tokensIn: 11,
      tokensOut: 4,
      now: new Date("2027-06-01T10:00:00.000Z"),
    });
    const row = systemClient.systemSqlite
      .prepare("SELECT * FROM agent_runs WHERE user_id = ?")
      .get(USER) as Record<string, unknown>;
    expect(row.provider).toBe("anthropic");
    expect(row.model).toBe("claude-test");
    expect(row.status).toBe("ok");
    expect(row.latency_ms).toBe(42);
    expect(row.tokens_in).toBe(11);
    expect(row.tokens_out).toBe(4);
  });
});
