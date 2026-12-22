import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-agent-model-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "model-test-session-secret-0123456789abcdef";
process.env.AGENT_SECRET = "model-test-agent-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");
type ModelModule = typeof import("./model-settings");
type ActionsModule = typeof import("@/app/(lifeos)/settings/agent/actions");
type SchemaModule = typeof import("@/server/db/schema");

let context: ContextModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
let model: ModelModule;
let actions: ActionsModule;
let schema: SchemaModule;
const USER = "model-settings-user";

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  systemClient.systemDb
    .insert(systemSchema.users)
    .values({
      id: USER,
      email: "model-settings@example.com",
      dbPath: path.join(process.env.USERS_DIR!, `${USER}.db`),
      role: "member",
      status: "active",
    })
    .run();
  model = await import("./model-settings");
  actions = await import("@/app/(lifeos)/settings/agent/actions");
  schema = await import("@/server/db/schema");
});

beforeEach(() => {
  context.openUserDb(USER).sqlite.prepare("delete from settings where key like 'agent.%'").run();
  delete process.env.AGENT_ALLOW_PRIVATE_BASE_URL;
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

function withUser<T>(fn: () => Promise<T>): Promise<T> {
  return context.runWithUserDb(context.openUserDb(USER), fn);
}

async function saveValid(key = "sk-live-secret-ABCD1234", extra: Partial<import("./model-settings").SaveAgentModelInput> = {}) {
  await model.saveAgentModelSettings({
    provider: "anthropic",
    model: "claude-test",
    baseUrl: "",
    dailyCap: 100,
    enabled: true,
    apiKey: key,
    ...extra,
  });
}

function captureConsole() {
  const lines: string[] = [];
  const levels = ["log", "warn", "error", "info", "debug"] as const;
  const originals = new Map<string, unknown>();
  const record = console as unknown as Record<string, (...args: unknown[]) => void>;
  for (const level of levels) {
    originals.set(level, record[level]);
    record[level] = (...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    };
  }
  return {
    lines,
    restore: () => {
      for (const level of levels) {
        record[level] = originals.get(level) as (...args: unknown[]) => void;
      }
    },
  };
}

function startServer(handler: http.RequestListener) {
  return new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const server = http.createServer((req, res) => {
      req.resume();
      req.on("end", () => handler(req, res));
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
}

describe("model settings", () => {
  it("encrypts the key, shows only the last four, and never returns the key", async () => {
    await withUser(async () => {
      const key = "sk-super-secret-value-9876";
      await model.saveAgentModelSettings({
        provider: "openai",
        model: "gpt-test",
        baseUrl: "",
        dailyCap: 42,
        enabled: false,
        apiKey: key,
        voiceLanguage: "en-IN",
      });
      const db = await context.getDb();
      const rows = await db.select().from(schema.settings);
      const map = new Map(rows.map((row) => [row.key, row.value]));
      expect(map.get("agent.key_enc")?.startsWith("v1.")).toBe(true);
      expect(map.get("agent.key_enc")).not.toContain(key);
      expect(map.get("agent.key_last4")).toBe("9876");
      expect(rows.some((row) => row.value.includes(key))).toBe(false);

      const view = await model.getAgentModelSettings();
      expect(view).toMatchObject({
        provider: "openai",
        model: "gpt-test",
        dailyCap: 42,
        enabled: false,
        hasKey: true,
        keyLast4: "9876",
        voiceLanguage: "en-IN",
        configured: true,
      });
      expect(JSON.stringify(view)).not.toContain(key);
      const runtime = await model.getAgentModelRuntime();
      expect(runtime?.apiKey).toBe(key);

      await model.removeAgentModelKey();
      const after = await model.getAgentModelSettings();
      expect(after.hasKey).toBe(false);
      expect(after.configured).toBe(false);
      expect(await model.getAgentModelRuntime()).toBeNull();
    });
  });

  it("validates provider, model, cap, voice language and the SSRF guard", async () => {
    await withUser(async () => {
      await expect(
        model.saveAgentModelSettings({
          provider: "gemini",
          model: " ",
          baseUrl: "",
          dailyCap: 100,
          enabled: true,
        }),
      ).rejects.toThrow(/model/i);
      await expect(
        model.saveAgentModelSettings({
          provider: "gemini",
          model: "gemini-test",
          baseUrl: "",
          dailyCap: 1001,
          enabled: true,
        }),
      ).rejects.toThrow(/cap/i);
      await expect(
        model.saveAgentModelSettings({
          provider: "gemini",
          model: "gemini-test",
          baseUrl: "",
          dailyCap: 100,
          enabled: true,
          voiceLanguage: "not a language!",
        }),
      ).rejects.toThrow(/language/i);
      await expect(
        model.saveAgentModelSettings({
          provider: "openai_compatible",
          model: "local",
          baseUrl: "http://localhost:11434/v1",
          dailyCap: 100,
          enabled: true,
        }),
      ).rejects.toThrow(/https/i);
      await expect(
        model.saveAgentModelSettings({
          provider: "openai_compatible",
          model: "local",
          baseUrl: "https://169.254.169.254/latest",
          dailyCap: 100,
          enabled: true,
        }),
      ).rejects.toThrow(/link-local|metadata/i);
    });
  });

  it("server actions never log or return the key", async () => {
    const consoleCapture = captureConsole();
    const key = "sk-action-secret-ZZZZ5555";
    try {
      await withUser(async () => {
        const saved = await actions.saveAgentModelSettingsAction({
          provider: "anthropic",
          model: "claude-test",
          baseUrl: "",
          dailyCap: 100,
          enabled: true,
          apiKey: key,
          voiceLanguage: "",
        });
        expect(saved).toEqual({ ok: true });
        const view = await model.getAgentModelSettings();
        expect(JSON.stringify(saved)).not.toContain(key);
        expect(JSON.stringify(view)).not.toContain(key);
        const removed = await actions.removeAgentModelKeyAction();
        expect(removed).toEqual({ ok: true });
      });
    } finally {
      consoleCapture.restore();
    }
    const combined = consoleCapture.lines.join("\n");
    expect(combined).not.toContain(key);
  });

  it("test connection returns plain outcomes and never echoes the key", async () => {
    const server = await startServer((req, res) => {
      if (req.url === "fail") return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { role: "assistant", content: "OK" } }],
        }),
      );
    });
    process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "1";
    const consoleCapture = captureConsole();
    const key = "sk-connect-secret-QWER1234";
    try {
      await withUser(async () => {
        await saveValid(key, {
          provider: "openai_compatible",
          model: "test-model",
          baseUrl: `${server.url}/v1`,
        });
        const connected = await actions.testAgentModelConnectionAction();
        expect(connected).toEqual({ ok: true, message: "Connected" });
        expect(JSON.stringify(connected)).not.toContain(key);
      });
    } finally {
      consoleCapture.restore();
      await server.close();
    }
    expect(consoleCapture.lines.join("\n")).not.toContain(key);
  });

  it("test connection maps an invalid key to a plain message", async () => {
    const server = await startServer((_req, res) => {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "invalid api key sk-connect-secret-QWER1234" } }));
    });
    process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "1";
    try {
      await withUser(async () => {
        const key = "sk-connect-secret-QWER1234";
        await saveValid(key, {
          provider: "openai_compatible",
          model: "test-model",
          baseUrl: `${server.url}/v1`,
        });
        const result = await actions.testAgentModelConnectionAction();
        expect(result).toEqual({ ok: false, message: "The provider said the key is invalid." });
        expect(JSON.stringify(result)).not.toContain(key);
      });
    } finally {
      await server.close();
    }
  });

  it("test connection maps an unreachable provider plainly", async () => {
    process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "1";
    await withUser(async () => {
      await saveValid("sk-network-secret-0000", {
        provider: "openai_compatible",
        model: "test-model",
        baseUrl: "http://127.0.0.1:1/v1",
      });
      const result = await actions.testAgentModelConnectionAction();
      expect(result).toEqual({ ok: false, message: "Couldn't reach the provider." });
    });
  });
});
