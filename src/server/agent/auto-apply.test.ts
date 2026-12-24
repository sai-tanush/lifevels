import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-agent-auto-apply-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "auto-apply-test-session-secret-0123456789abcdef";
process.env.AGENT_SECRET = "auto-apply-test-agent-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");
type SchemaModule = typeof import("@/server/db/schema");
type ActionsModule = typeof import("./actions");
type AutoApplyModule = typeof import("./auto-apply");
type ModelModule = typeof import("./model-settings");
type LoopModule = typeof import("./loop");
type AccountService = typeof import("@/server/services/accounts");
type TaskService = typeof import("@/server/services/tasks");
type TrackerService = typeof import("@/server/services/trackers");
type SettingsActions = typeof import("@/app/(lifeos)/settings/agent/actions");
type RegistryModule = typeof import("./registry");
import type { ChatRequest, ChatResponse } from "./providers/types";

let context: ContextModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
let schema: SchemaModule;
let actions: ActionsModule;
let autoApply: AutoApplyModule;
let model: ModelModule;
let loop: LoopModule;
let accounts: AccountService;
let tasks: TaskService;
let trackers: TrackerService;
let settingsActions: SettingsActions;
let registry: RegistryModule;

const USER = "auto-apply-user";
const T0 = new Date("2027-05-10T10:00:00.000Z");

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  systemClient.systemDb
    .insert(systemSchema.users)
    .values({
      id: USER,
      email: "auto-apply@example.com",
      dbPath: path.join(process.env.USERS_DIR!, `${USER}.db`),
      role: "member",
      status: "active",
    })
    .run();
  schema = await import("@/server/db/schema");
  actions = await import("./actions");
  autoApply = await import("./auto-apply");
  model = await import("./model-settings");
  loop = await import("./loop");
  accounts = await import("@/server/services/accounts");
  tasks = await import("@/server/services/tasks");
  trackers = await import("@/server/services/trackers");
  settingsActions = await import("@/app/(lifeos)/settings/agent/actions");
  registry = await import("./registry");
  context.openUserDb(USER).sqlite.exec(`
    insert into trackers (id, name, kind, unit, target_value) values
      ('test-meditation', 'Meditation', 'bool', '', 1),
      ('test-reading', 'Reading', 'count', 'pages', 20);
  `);
});

function asUser<T>(fn: () => Promise<T> | T): Promise<T> {
  return Promise.resolve(context.runWithUserDb(context.openUserDb(USER), fn));
}

beforeEach(async () => {
  await asUser(async () => {
    const sqlite = context.openUserDb(USER).sqlite;
    sqlite.exec(`
      delete from agent_actions;
      delete from agent_messages;
      delete from agent_usage;
      delete from tasks;
      delete from tracker_logs;
      delete from daily_entries;
      delete from wins;
      delete from transactions;
      delete from fin_accounts;
      delete from settings where key like 'agent.%';
    `);
    await accounts.createAccount({
      name: "HDFC Savings",
      type: "savings",
      institution: "HDFC",
      openingBalancePaise: 100000,
      openingDate: "2027-01-01",
      color: "gray",
      note: null,
    });
  });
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

function chatTextFor(toolName: string, rawInput: unknown): string {
  const input =
    rawInput && typeof rawInput === "object" ? (rawInput as Record<string, unknown>) : {};
  if (toolName === "add_expense" || toolName === "add_income") {
    return `spent ${String(input.amount)} on lunch from ${String(input.account)}`;
  }
  if (toolName === "log_habit") return `did ${String(input.habit)} today`;
  if (toolName === "add_task") return `add a task ${String(input.title)}`;
  return "test request";
}

function callTool(
  toolName: string,
  rawInput: unknown,
  options: { autoApply?: boolean; now?: Date } = {},
) {
  const requestText = chatTextFor(toolName, rawInput);
  return asUser(() =>
    actions.executeToolRequest({
      toolName,
      rawInput,
      scopes: registry.ALL_AGENT_SCOPES,
      source: "chat",
      requestText,
      chatContextText: requestText,
      tokenId: null,
      autoApply: options.autoApply ?? false,
      now: options.now ?? T0,
    }),
  );
}

function textResponse(text: string): ChatResponse {
  return {
    text,
    toolCalls: [],
    usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 },
  };
}

function toolResponse(name: string, args: Record<string, unknown>): ChatResponse {
  return {
    text: "",
    toolCalls: [{ id: `call_${name}`, name, args }],
    usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 },
  };
}

describe("auto-apply settings and enforcement", () => {
  it("is off by default with all simple tools allowed and a daily cap of 30", async () => {
    const view = await asUser(() => autoApply.getAgentAutoApplySettings());
    expect(view).toMatchObject({ enabled: false, dailyCap: 30 });
    expect(view.tools.length).toBe(7);
    expect(view.tools).toContain("log_habit");
    expect(view.tools).not.toContain("add_expense");
  });

  it("never allows money tools even when a request or stored setting tries to enable them", async () => {
    await asUser(async () => {
      await expect(
        autoApply.saveAgentAutoApplySettings({
          enabled: true,
          tools: ["log_habit", "add_expense"],
          dailyCap: 30,
        }),
      ).rejects.toThrow(/Money tools always ask first/);
    });
    const unchanged = await asUser(() => autoApply.getAgentAutoApplySettings());
    expect(unchanged.enabled).toBe(false);

    const crafted = await asUser(() =>
      settingsActions.saveAgentAutoApplySettingsAction({
        enabled: true,
        tools: ["add_expense"],
        dailyCap: 30,
      }),
    );
    expect(crafted.ok).toBe(false);
    if (!crafted.ok) expect(crafted.error).toMatch(/Money tools always ask first/);

    // Even a tampered row is filtered when read, and the action stays a proposal.
    await asUser(async () => {
      const db = await context.getDb();
      await db
        .insert(schema.settings)
        .values({
          key: "agent.auto_apply_tools",
          value: JSON.stringify(["add_expense", "add_income", "log_habit"]),
        })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { value: JSON.stringify(["add_expense", "add_income", "log_habit"]) },
        });
      await autoApply.setAgentAutoApplyEnabled(true);
    });
    const filtered = await asUser(() => autoApply.getAgentAutoApplySettings());
    expect(filtered.tools).toEqual(["log_habit"]);
    expect(await asUser(() => autoApply.shouldAutoApplyInApp("add_expense"))).toBe(false);
    const money = await callTool(
      "add_expense",
      { amount: 120, account: "HDFC Savings", category: "Food" },
      { autoApply: true },
    );
    expect(money.kind).toBe("proposed");
    expect(await asUser(() => actions.listAgentActions())).toMatchObject({
      actions: [expect.objectContaining({ status: "proposed", autoApplied: false })],
    });
  });

  it("auto-applies allowed simple changes, writes agent_actions and stops at the daily cap", async () => {
    await asUser(() =>
      autoApply.saveAgentAutoApplySettings({
        enabled: true,
        tools: ["add_task", "log_habit"],
        dailyCap: 2,
      }),
    );
    expect(await asUser(() => autoApply.shouldAutoApplyInApp("add_task"))).toBe(true);

    const first = await callTool("add_task", { title: "Auto one" }, { autoApply: true });
    expect(first.kind).toBe("applied");
    if (first.kind === "applied") {
      expect(first.action.autoApplied).toBe(true);
      expect(first.action.canUndo).toBe(true);
    }
    const log = await callTool("log_habit", { habit: "Meditation", value: 1 }, { autoApply: true });
    expect(log.kind).toBe("applied");

    const capped = await callTool("add_task", { title: "Auto three" }, { autoApply: true });
    expect(capped.kind).toBe("proposed");
    if (capped.kind === "proposed") expect(capped.action.autoApplied).toBe(false);

    const rows = await asUser(() => actions.listAgentActions({ limit: 10 }));
    expect(rows.actions.filter((row) => row.autoApplied)).toHaveLength(2);
    expect(rows.actions.find((row) => row.autoApplied)?.status).toBe("applied");
    expect(
      await asUser(() => tasks.listTasks({})).then((list) => list.map((task) => task.title)),
    ).toEqual(["Auto one"]);
    expect(await asUser(() => autoApply.countAutoAppliesToday({ today: "2027-05-10", timezone: "Asia/Kolkata" }))).toBe(2);

    // The cap resets on the next local day.
    const nextDay = new Date("2027-05-11T10:00:00.000Z");
    const afterReset = await callTool("add_task", { title: "Auto next day" }, { autoApply: true, now: nextDay });
    expect(afterReset.kind).toBe("applied");
  });

  it("pauses in-app auto-apply instantly while token auto-apply keeps its own flag", async () => {
    await asUser(() =>
      autoApply.saveAgentAutoApplySettings({
        enabled: true,
        tools: ["add_task", "log_habit"],
        dailyCap: 30,
      }),
    );
    expect(await asUser(() => autoApply.shouldAutoApplyInApp("add_task"))).toBe(true);

    const paused = await asUser(() => settingsActions.setAgentAutoApplyEnabledAction(false));
    expect(paused.ok).toBe(true);
    expect(await asUser(() => autoApply.shouldAutoApplyInApp("add_task"))).toBe(false);

    const pausedInApp = await callTool("add_task", { title: "Paused in app" });
    expect(pausedInApp.kind).toBe("proposed");

    // Tokens keep their own auto_apply flag; it is only restricted to the allowed list.
    const tokenAuto = await callTool("add_task", { title: "Token auto" }, { autoApply: true });
    expect(tokenAuto.kind).toBe("applied");
    const moneyToken = await callTool(
      "add_expense",
      { amount: 50, account: "HDFC Savings", category: "Food" },
      { autoApply: true },
    );
    expect(moneyToken.kind).toBe("proposed");
  });

  it("auto-applies through the chat loop with an Undo-able action and falls back to proposals when paused", async () => {
    await asUser(async () => {
      await autoApply.saveAgentAutoApplySettings({
        enabled: true,
        tools: ["log_habit"],
        dailyCap: 30,
      });
      await model.saveAgentModelSettings({
        provider: "anthropic",
        model: "fake-model",
        baseUrl: "",
        dailyCap: 50,
        enabled: true,
        apiKey: "sk-auto-apply-test-key-1234",
      });
    });

    const requests: ChatRequest[] = [];
    const provider = async (request: ChatRequest): Promise<ChatResponse> => {
      requests.push(request);
      if (requests.length === 1) {
        return toolResponse("log_habit", { habit: "Meditation", value: 1 });
      }
      return textResponse("Logged Meditation.");
    };
    const turn = await asUser(() =>
      loop.runAgentTurn({
        userText: "log meditation",
        conversationId: "conv-auto-1",
        now: T0,
        provider,
      }),
    );
    expect(turn.ok).toBe(true);
    if (!turn.ok) return;
    expect(turn.proposalIds).toHaveLength(1);
    const toolMessage = requests[1].messages.find((message) => message.role === "tool");
    expect(toolMessage && toolMessage.role === "tool" ? toolMessage.content : "").toContain(
      "applied automatically",
    );
    const applied = await asUser(() => actions.listAgentActions({ limit: 5 }));
    expect(applied.actions[0]).toMatchObject({ tool: "log_habit", status: "applied", autoApplied: true });
    const overview = await asUser(() => trackers.getTrackersOverview("2027-05-10"));
    expect(overview.find((row) => row.name === "Meditation")?.loggedToday).toBe(true);

    // Pause then ask again: the same tool now creates a proposal.
    await asUser(() => autoApply.setAgentAutoApplyEnabled(false));
    const secondRequests: ChatRequest[] = [];
    const secondProvider = async (
      request: ChatRequest,
    ): Promise<ChatResponse> => {
      secondRequests.push(request);
      if (secondRequests.length === 1) {
        return toolResponse("log_habit", { habit: "Reading", value: 3 });
      }
      return textResponse("I drafted it for you to confirm.");
    };
    const second = await asUser(() =>
      loop.runAgentTurn({
        userText: "log 3 pages of reading",
        conversationId: "conv-auto-2",
        now: T0,
        provider: secondProvider,
      }),
    );
    expect(second.ok).toBe(true);
    const pending = await asUser(() => actions.listPendingAgentActions());
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ tool: "log_habit", status: "proposed", autoApplied: false });
  });
});
