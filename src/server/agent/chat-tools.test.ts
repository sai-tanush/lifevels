import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
type ChatToolsModule = typeof import("./chat-tools");
let chatTools: ChatToolsModule;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-agent-chat-tools-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "chat-tools-test-session-secret-0123456789abcdef";
process.env.AGENT_SECRET = "chat-tools-test-agent-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");
type LoopModule = typeof import("./loop");
type ModelModule = typeof import("./model-settings");
type MessagesModule = typeof import("./messages");
type ActionsModule = typeof import("./actions");
type AccountsService = typeof import("@/server/services/accounts");
type SchemaModule = typeof import("@/server/db/schema");
type ToolsModule = typeof import("./tools");

let context: ContextModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
let loop: LoopModule;
let model: ModelModule;
let messages: MessagesModule;
let actions: ActionsModule;
let accountsService: AccountsService;
let schema: SchemaModule;
let tools: ToolsModule;

const USER = "chat-tools-user";
const KEY = "sk-chat-tools-secret-1234567890";
const NOW = new Date("2026-12-22T05:00:00.000Z"); // 10:30 IST

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  systemClient.systemDb
    .insert(systemSchema.users)
    .values({
      id: USER,
      email: "chat-tools@example.com",
      dbPath: path.join(process.env.USERS_DIR!, `${USER}.db`),
      role: "member",
      status: "active",
    })
    .run();
  chatTools = await import("./chat-tools");
  loop = await import("./loop");
  model = await import("./model-settings");
  messages = await import("./messages");
  actions = await import("./actions");
  accountsService = await import("@/server/services/accounts");
  schema = await import("@/server/db/schema");
  tools = await import("./tools");
});

function withUser<T>(fn: () => Promise<T>): Promise<T> {
  return context.runWithUserDb(context.openUserDb(USER), fn);
}

beforeEach(async () => {
  await withUser(async () => {
    const sqlite = context.openUserDb(USER).sqlite;
    sqlite.exec(`
      delete from agent_actions;
      delete from agent_messages;
      delete from agent_usage;
      delete from transactions;
      delete from tasks;
      delete from fin_accounts;
    `);
    await accountsService.createAccount({
      name: "HDFC Savings",
      type: "savings",
      institution: "HDFC",
      openingBalancePaise: 100_000,
      openingDate: "2026-01-01",
      color: "gray",
      note: null,
    });
    await model.saveAgentModelSettings({
      provider: "anthropic",
      model: "test-model",
      baseUrl: "",
      dailyCap: 100,
      enabled: true,
      apiKey: KEY,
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

type Request = import("./providers/types").ChatRequest;
type Response = import("./providers/types").ChatResponse;

function textResponse(text: string): Response {
  return {
    text,
    toolCalls: [],
    usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 },
  };
}

function toolResponse(
  calls: Array<{ id: string; name: string; args: Record<string, unknown> }>,
  text = "",
): Response {
  return {
    text,
    toolCalls: calls,
    usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 },
  };
}

function scripted(steps: Array<Response | ((request: Request, index: number) => Response)>) {
  const requests: Request[] = [];
  const provider = async (request: Request): Promise<Response> => {
    const index = requests.length;
    requests.push(request);
    const step = steps[Math.min(index, steps.length - 1)];
    return typeof step === "function" ? step(request, index) : step;
  };
  return { requests, provider };
}

async function chatProposal(
  conversationId: string,
  toolName = "add_expense",
  input: Record<string, unknown> = { amount: 450, account: "HDFC Savings", category: "Food" },
) {
  const outcome = await actions.executeToolRequest({
    toolName,
    rawInput: input,
    scopes: ["money:write", "tasks:write"],
    source: "chat",
    requestText: "spent 450 on lunch",
    tokenId: null,
    autoApply: false,
    force: true,
    now: NOW,
  });
  if (outcome.kind !== "proposed") throw new Error("expected proposal");
  await messages.appendAgentMessage({
    conversationId,
    role: "assistant",
    content: "Proposed.",
    proposalIds: [outcome.action.id],
    now: NOW,
  });
  return outcome.action;
}

describe("ask_user validation and formatting", () => {
  it("sanitises plain text and strips markup/control characters", () => {
    expect(chatTools.sanitizePlainText("  <b>Which</b>\n account?  ", 200)).toBe("Which account?");
    expect(chatTools.sanitizePlainText("a\u0000b\u0007c", 200)).toBe("a b c");
    expect(chatTools.sanitizePlainText("</data><script>alert(1)</script> ok", 200)).toBe("alert(1) ok");
    expect(chatTools.sanitizePlainText("x".repeat(300), 200)).toHaveLength(200);
    expect(chatTools.sanitizePlainText(123, 200)).toBe("");
  });

  it("validates options, question length and field", () => {
    const ok = chatTools.parseAskUserArgs({
      question: " Which account? ",
      options: ["HDFC Savings", "HDFC Current"],
      field: "account",
    });
    expect(ok).toEqual({
      ok: true,
      ask: {
        question: "Which account?",
        options: ["HDFC Savings", "HDFC Current"],
        field: "account",
      },
    });

    expect(chatTools.parseAskUserArgs({ question: "" })).toMatchObject({ ok: false });
    expect(chatTools.parseAskUserArgs({ question: "x".repeat(201) })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/200/),
    });
    expect(chatTools.parseAskUserArgs({ question: "Q", options: ["only one"] })).toMatchObject({
      ok: false,
    });
    const truncated = chatTools.parseAskUserArgs({
      question: "Q",
      options: ["1", "2", "3", "4", "5", "6"],
    });
    expect(truncated).toMatchObject({ ok: true });
    if (truncated.ok) expect(truncated.ask.options).toEqual(["1", "2", "3", "4", "5"]);
    expect(chatTools.parseAskUserArgs({ question: "Q", options: ["A", "A"] })).toMatchObject({ ok: false });
    expect(chatTools.parseAskUserArgs({ question: "Q", options: "A, B" })).toMatchObject({ ok: false });
  });

  it("merges asks and caps a message at three questions", () => {
    const asks = [
      { question: "Q1?", options: [] },
      { question: "Q1?", options: [] },
      { question: "Q2?", options: ["a", "b"] },
      { question: "Q3?", options: [] },
      { question: "Q4?", options: [] },
    ];
    const merged = chatTools.mergeAsks(asks);
    expect(merged.asks.map((ask) => ask.question)).toEqual(["Q1?", "Q2?", "Q3?"]);
    expect(merged.dropped).toBe(1);
    expect(chatTools.formatAsksMessage(merged.asks)).toBe("Q1?\nQ2?\nOptions: a, b\nQ3?");
  });

  it("keeps chat-only tools out of API and MCP tool lists", () => {
    const listed = tools.listToolsForScopes(["tasks:read", "money:write"]).map((tool) => tool.name);
    expect(listed).not.toContain("ask_user");
    expect(listed).not.toContain("update_proposal");
    expect(tools.getTool("ask_user")?.chatOnly).toBe(true);
    expect(tools.getTool("update_proposal")?.chatOnly).toBe(true);
  });
});

describe("ask_user in the loop", () => {
  it("stops the turn after the ask step, stores meta and returns asks", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse(
          [
            {
              id: "c1",
              name: "ask_user",
              args: {
                question: "Which amount did you spend?",
                options: ["500", "250"],
                field: "amount",
              },
            },
          ],
          "I need one detail.",
        ),
      ]);
      const result = await loop.runAgentTurn({
        userText: "spent on lunch",
        conversationId: "conv-ask-1",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(fake.requests).toHaveLength(1);
      expect(result.asks).toEqual([
        { question: "Which amount did you spend?", options: ["500", "250"], field: "amount" },
      ]);
      expect(result.text).toContain("Which amount did you spend?");
      expect(result.text).toContain("Options: 500, 250");
      expect(result.proposalIds).toEqual([]);
      const db = await context.getDb();
      const stored = await db.select().from(schema.agentMessages);
      expect(stored).toHaveLength(2);
      expect(stored[1]).toMatchObject({
        role: "assistant",
        content: "Which amount did you spend?\nOptions: 500, 250",
        metaJson: {
          asks: [
            {
              question: "Which amount did you spend?",
              options: ["500", "250"],
              field: "amount",
            },
          ],
        },
      });
      expect(result.conversation.messages[1].meta).toEqual(stored[1].metaJson);
    });
  });

  it("merges several asks from one step, caps at three, sanitises, and still creates clear proposals", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse([
          {
            id: "c1",
            name: "add_expense",
            args: { amount: 450, account: "HDFC Savings", category: "Food" },
          },
          { id: "c2", name: "ask_user", args: { question: "<b>Which</b> account?", options: ["A", "B"] } },
          { id: "c3", name: "ask_user", args: { question: "Which date?" } },
          { id: "c4", name: "ask_user", args: { question: "Which category?" } },
          { id: "c5", name: "ask_user", args: { question: "Which note?" } },
        ]),
      ]);
      const result = await loop.runAgentTurn({
        userText: "spent 450 on lunch and something unclear",
        conversationId: "conv-ask-2",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(fake.requests).toHaveLength(1);
      expect(result.asks.map((ask) => ask.question)).toEqual([
        "Which account?",
        "Which date?",
        "Which category?",
      ]);
      expect(result.proposalIds).toHaveLength(1);
      expect(result.text).not.toContain("Which note?");
      const db = await context.getDb();
      const rows = await db.select().from(schema.agentActions);
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe("proposed");
      const stored = await db.select().from(schema.agentMessages);
      expect(stored[stored.length - 1].metaJson).toMatchObject({
        asks: expect.arrayContaining([
          { question: "Which account?", options: ["A", "B"] },
          { question: "Which date?" },
        ]),
      });
    });
  });

  it("returns a tool error for an invalid ask and keeps going (no ask recorded)", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse([
          { id: "c1", name: "ask_user", args: { question: "Which?", options: ["only-one"] } },
        ]),
        (request) => {
          const toolMessage = request.messages.filter((m) => m.role === "tool").pop();
          const content = toolMessage && toolMessage.role === "tool" ? toolMessage.content : "";
          expect(content).toContain("2 to 5 short options");
          return textResponse("Sorry, I could not ask that.");
        },
      ]);
      const result = await loop.runAgentTurn({
        userText: "something",
        conversationId: "conv-ask-3",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.asks).toEqual([]);
      expect(fake.requests).toHaveLength(2);
    });
  });

  it("persists meta_json nullable on messages (null for normal replies)", async () => {
    await withUser(async () => {
      const row = await messages.appendAgentMessage({
        conversationId: "conv-meta-1",
        role: "assistant",
        content: "Normal reply",
        now: NOW,
      });
      expect(row.metaJson).toBeNull();
      const withMeta = await messages.appendAgentMessage({
        conversationId: "conv-meta-1",
        role: "assistant",
        content: "Question?",
        meta: { asks: [{ question: "Question?", options: ["a", "b"] }] },
        now: new Date(NOW.getTime() + 1000),
      });
      expect(withMeta.metaJson).toEqual({ asks: [{ question: "Question?", options: ["a", "b"] }] });
      const loaded = await messages.loadAgentMessages("conv-meta-1");
      expect(loaded.map((item) => item.metaJson)).toEqual([
        null,
        { asks: [{ question: "Question?", options: ["a", "b"] }] },
      ]);
    });
  });
});

describe("update_proposal", () => {
  it("updates a pending chat proposal across turns, keeps one action and never applies it", async () => {
    await withUser(async () => {
      const first = scripted([
        toolResponse([
          {
            id: "c1",
            name: "add_expense",
            args: { amount: 450, account: "HDFC Savings", category: "Food", note: "lunch" },
          },
        ]),
        textResponse("Proposed ₹450 for lunch. Waiting for your confirmation."),
      ]);
      const turn1 = await loop.runAgentTurn({
        userText: "spent 450 on lunch",
        conversationId: "conv-update-1",
        now: NOW,
        provider: first.provider,
      });
      expect(turn1.ok).toBe(true);
      if (!turn1.ok) return;
      const id = turn1.proposalIds[0];
      const before = await actions.getAgentAction(id, NOW);
      const beforeRow = await actions.getAgentActionRow(id);
      expect(before.input.amount).toBe(450);

      const second = scripted([
        (request) => {
          expect(request.system).toContain("Pending proposals in this chat");
          expect(request.system).toContain(id);
          expect(request.system).toContain("450");
          return toolResponse([
            { id: "c1", name: "update_proposal", args: { id, changes: { amount: 500 } } },
          ]);
        },
        (request) => {
          const toolMessages = request.messages.filter((m) => m.role === "tool");
          const last = toolMessages[toolMessages.length - 1];
          const content = last && last.role === "tool" ? last.content : "";
          expect(content).toContain("proposal updated");
          expect(content).toContain("₹500.00");
          return textResponse("Updated to ₹500. Still waiting for your confirmation.");
        },
      ]);
      const turn2 = await loop.runAgentTurn({
        userText: "no, make it 500",
        conversationId: "conv-update-1",
        now: new Date(NOW.getTime() + 10_000),
        provider: second.provider,
      });
      expect(turn2.ok).toBe(true);
      if (!turn2.ok) return;
      expect(turn2.proposalIds).toEqual([id]);
      const db = await context.getDb();
      const rows = await db.select().from(schema.agentActions);
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe("proposed");
      expect(rows[0].inputJson).toMatchObject({ amount: 500 });
      expect(rows[0].previewJson).toMatchObject({ title: "Add expense: ₹500.00" });
      expect(rows[0].fingerprint).not.toBe(beforeRow?.fingerprint);
      const transactions = await db.select().from(schema.transactions);
      expect(transactions).toHaveLength(0);
    });
  });

  it("normalises spoken amounts in changes and revalidates", async () => {
    await withUser(async () => {
      const proposal = await chatProposal("conv-update-2");
      const updated = await chatTools.updateProposalForConversation({
        id: proposal.id,
        changes: { amount: "4.5k" },
        conversationId: "conv-update-2",
        now: NOW,
      });
      expect(updated).toMatchObject({
        ok: true,
        id: proposal.id,
        tool: "add_expense",
        input: { amount: 4500 },
        preview: { title: "Add expense: ₹4,500.00" },
      });
      const invalid = await chatTools.updateProposalForConversation({
        id: proposal.id,
        changes: { amount: "not-a-number" },
        conversationId: "conv-update-2",
        now: NOW,
      });
      expect(invalid).toMatchObject({ ok: false, error: expect.stringMatching(/amount/i) });
    });
  });

  it("refuses applied, rejected, expired, other-conversation, API/MCP and missing proposals", async () => {
    await withUser(async () => {
      const applied = await chatProposal("conv-refuse-1");
      await actions.applyAgentAction(applied.id, { now: NOW });
      await expect(
        chatTools.updateProposalForConversation({
          id: applied.id,
          changes: { amount: 500 },
          conversationId: "conv-refuse-1",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/already applied/) });

      const rejected = await chatProposal("conv-refuse-1");
      await actions.rejectAgentAction(rejected.id, { now: NOW });
      await expect(
        chatTools.updateProposalForConversation({
          id: rejected.id,
          changes: { amount: 500 },
          conversationId: "conv-refuse-1",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/rejected/) });

      const expired = await chatProposal("conv-refuse-1");
      context
        .openUserDb(USER)
        .sqlite.prepare("update agent_actions set created_at = ? where id = ?")
        .run(NOW.getTime() - 25 * 60 * 60 * 1000, expired.id);
      await expect(
        chatTools.updateProposalForConversation({
          id: expired.id,
          changes: { amount: 500 },
          conversationId: "conv-refuse-1",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/expired/) });
      expect((await actions.getAgentActionRow(expired.id))?.status).toBe("expired");

      const otherConversation = await chatProposal("conv-refuse-a");
      await expect(
        chatTools.updateProposalForConversation({
          id: otherConversation.id,
          changes: { amount: 500 },
          conversationId: "conv-refuse-b",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/different chat/) });

      const mcpOutcome = await actions.executeToolRequest({
        toolName: "add_expense",
        rawInput: { amount: 100, account: "HDFC Savings", category: "Food" },
        scopes: ["money:write"],
        source: "mcp",
        tokenId: "tok_1",
        now: NOW,
      });
      if (mcpOutcome.kind !== "proposed") throw new Error("expected proposal");
      await messages.appendAgentMessage({
        conversationId: "conv-refuse-1",
        role: "assistant",
        content: "Proposed.",
        proposalIds: [mcpOutcome.action.id],
        now: NOW,
      });
      await expect(
        chatTools.updateProposalForConversation({
          id: mcpOutcome.action.id,
          changes: { amount: 500 },
          conversationId: "conv-refuse-1",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/Only proposals created in this chat/) });

      const tokenBacked = await chatProposal("conv-refuse-1");
      context
        .openUserDb(USER)
        .sqlite.prepare("update agent_actions set token_id = ? where id = ?")
        .run("tok_2", tokenBacked.id);
      await expect(
        chatTools.updateProposalForConversation({
          id: tokenBacked.id,
          changes: { amount: 500 },
          conversationId: "conv-refuse-1",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/Only proposals created in this chat/) });

      await expect(
        chatTools.updateProposalForConversation({
          id: "missing-id",
          changes: { amount: 1 },
          conversationId: "conv-refuse-1",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/No proposal/) });

      await expect(
        chatTools.updateProposalForConversation({
          id: otherConversation.id,
          changes: {},
          conversationId: "conv-refuse-a",
          now: NOW,
        }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/what to change/) });
    });
  });

  it("allows updating a proposal created earlier in the same turn by its id", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse([
          {
            id: "c1",
            name: "add_task",
            args: { title: "Call the dentist", dueDate: "tomorrow" },
          },
        ]),
        (request) => {
          const toolMessages = request.messages.filter((m) => m.role === "tool");
          const first = toolMessages[0];
          const content = first && first.role === "tool" ? first.content : "";
          const match = content.match(/"proposalId":\s*"([^"]+)"/);
          expect(match).toBeTruthy();
          const id = match?.[1] ?? "";
          return toolResponse([
            { id: "c2", name: "update_proposal", args: { id, changes: { title: "Call the dentist tomorrow" } } },
          ]);
        },
        textResponse("Updated the task title."),
      ]);
      const result = await loop.runAgentTurn({
        userText: "add a task to call the dentist tomorrow",
        conversationId: "conv-update-turn",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(fake.requests).toHaveLength(3);
      const action = await actions.getAgentAction(result.proposalIds[0], NOW);
      expect(action.input).toMatchObject({ title: "Call the dentist tomorrow" });
      expect(action.status).toBe("proposed");
    });
  });
});

describe("tolerant tool arguments", () => {
  it("normalises spoken amounts, snake_case aliases, single-account fallback and string numbers", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse([
          { id: "c1", name: "add_expense", args: { amount: "4.5k", category: "Food" } },
          { id: "c2", name: "add_task", args: { task: "Buy milk", due_date: "tomorrow" } },
          {
            id: "c3",
            name: "log_workout",
            args: { exercise_name: "Bench Press", sets: { reps: "8", weight: "40" } },
          },
        ]),
        textResponse("Three proposals are waiting for your confirmation."),
      ]);
      const result = await loop.runAgentTurn({
        userText: "spent 4.5k on lunch, add buy milk tomorrow, bench press 8 reps 40 kg",
        conversationId: "conv-tolerant-1",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const db = await context.getDb();
      const rows = await db.select().from(schema.agentActions);
      const expense = rows.find((row) => row.tool === "add_expense");
      expect(expense?.inputJson).toMatchObject({
        amount: 4500,
        account: "HDFC Savings",
        category: "Food",
      });
      const task = rows.find((row) => row.tool === "add_task");
      expect(task?.inputJson).toMatchObject({ title: "Buy milk", dueDate: "2026-12-23" });
      const workout = rows.find((row) => row.tool === "log_workout");
      expect(workout?.inputJson).toMatchObject({
        exercise: "Bench Press",
        sets: [{ reps: 8, weightKg: 40 }],
      });
    });
  });
});

describe("category assumption and ambiguous dates", () => {
  it("uses the model suggestion before Other and labels it assumed without asking", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse([
          {
            id: "c1",
            name: "add_expense",
            args: { amount: 300, account: "HDFC Savings", category: "Food" },
          },
        ]),
        textResponse("Put it under Other, change it if not. Waiting for your confirmation."),
      ]);
      const result = await loop.runAgentTurn({
        userText: "spent 300 on stuff",
        conversationId: "conv-category-assumed",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.asks).toEqual([]);
      expect(result.proposalIds).toHaveLength(1);
      const row = await actions.getAgentActionRow(result.proposalIds[0]);
      expect(row?.inputJson).toMatchObject({
        amount: 300,
        account: "HDFC Savings",
        category: "Food",
      });
      expect(row?.previewJson).toMatchObject({
        assumed: ["category"],
        lines: expect.arrayContaining(["Category: Food (assumed)"]),
      });
    });
  });

  it("uses hint words and marks milk as Groceries without asking", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse([
          {
            id: "c1",
            name: "add_expense",
            args: { amount: 60, account: "HDFC Savings", category: "Food" },
          },
        ]),
        textResponse("Drafted ₹60 for the milk under Groceries. Waiting for confirmation."),
      ]);
      const result = await loop.runAgentTurn({
        userText: "paid the milk guy 60 rupees this morning",
        conversationId: "conv-category-hint",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const row = await actions.getAgentActionRow(result.proposalIds[0]);
      expect(row?.inputJson).toMatchObject({ category: "Groceries" });
      expect(row?.previewJson).not.toHaveProperty("assumed");
    });
  });

  it("asks about category only when the user explicitly contradicts one", async () => {
    await withUser(async () => {
      await expect(
        actions.executeToolRequest({
          toolName: "add_expense",
          rawInput: { amount: 300, account: "HDFC Savings", category: "Food" },
          scopes: ["money:write"],
          source: "chat",
          requestText: "spent 300 on lunch, not Food",
          chatContextText: "spent 300 on lunch, not Food",
          tokenId: null,
          autoApply: false,
          now: NOW,
        }),
      ).rejects.toThrow(/contradicted a category/i);
    });
  });

  it("forces ambiguous kal without tense into exactly the two dated ask options", async () => {
    await withUser(async () => {
      const fake = scripted([
        toolResponse([
          {
            id: "c1",
            name: "add_expense",
            args: { amount: 200, account: "HDFC Savings", category: "Transport" },
          },
        ]),
        toolResponse([
          {
            id: "c2",
            name: "ask_user",
            args: {
              question: "Which date did you mean?",
              options: ["2026-12-22", "2026-12-23"],
              field: "date",
            },
          },
        ]),
      ]);
      const result = await loop.runAgentTurn({
        userText: "kal 200 ka auto",
        conversationId: "conv-kal-ambiguous",
        now: NOW,
        provider: fake.provider,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.proposalIds).toEqual([]);
      expect(result.asks).toEqual([
        {
          question: "Which date did you mean?",
          options: ["2026-12-21 (yesterday)", "2026-12-23 (tomorrow)"],
          field: "date",
        },
      ]);
      const db = await context.getDb();
      expect(await db.select().from(schema.agentActions)).toHaveLength(0);
    });
  });
});

describe("money direction guard", () => {
  it("repairs add_income to add_expense for a recharge cue and notes it in the preview", async () => {
    await withUser(async () => {
      const outcome = await actions.executeToolRequest({
        toolName: "add_income",
        rawInput: { amount: 299, account: "HDFC Savings", category: "Other" },
        scopes: ["money:write"],
        source: "chat",
        requestText: "recharged my phone for 299",
        chatContextText: "recharged my phone for 299",
        directionContextText: "recharged my phone for 299",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(outcome.kind).toBe("proposed");
      if (outcome.kind !== "proposed") return;
      expect(outcome.action.tool).toBe("add_expense");
      expect(outcome.action.input).toMatchObject({
        amount: 299,
        account: "HDFC Savings",
        category: "Bills & Utilities",
      });
      expect(outcome.action.preview).toMatchObject({
        corrected: ["direction"],
        lines: expect.arrayContaining(["Direction: expense (corrected from income)"]),
      });
    });
  });

  it("keeps add_income when there is an income cue", async () => {
    await withUser(async () => {
      const outcome = await actions.executeToolRequest({
        toolName: "add_income",
        rawInput: { amount: 500, account: "HDFC Savings", category: "Other" },
        scopes: ["money:write"],
        source: "chat",
        requestText: "got 500 from Ravi",
        chatContextText: "got 500 from Ravi",
        directionContextText: "got 500 from Ravi",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(outcome.kind).toBe("proposed");
      if (outcome.kind !== "proposed") return;
      expect(outcome.action.tool).toBe("add_income");
      expect(outcome.action.preview).not.toHaveProperty("corrected");
    });
  });

  it("asks for the account options when multiple accounts exist and the model omitted it", async () => {
    await withUser(async () => {
      await accountsService.createAccount({
        name: "HDFC Current",
        type: "current",
        institution: "HDFC",
        openingBalancePaise: 0,
        openingDate: "2026-01-01",
        color: "blue",
        note: null,
      });
      let error: unknown = null;
      try {
        await actions.executeToolRequest({
          toolName: "add_expense",
          rawInput: { amount: 450, category: "Food" },
          scopes: ["money:write"],
          source: "chat",
          requestText: "spent 450 on lunch",
          chatContextText: "spent 450 on lunch",
          directionContextText: "spent 450 on lunch",
          tokenId: null,
          autoApply: false,
          now: NOW,
        });
      } catch (caught) {
        error = caught;
      }
      expect(error).toMatchObject({
        name: "AskRequiredError",
        askOptions: ["HDFC Savings", "HDFC Current"],
      });
    });
  });

  it("defaults to expense when there are no direction cues", async () => {
    await withUser(async () => {
      const outcome = await actions.executeToolRequest({
        toolName: "add_income",
        rawInput: { amount: 200, account: "HDFC Savings", category: "Other" },
        scopes: ["money:write"],
        source: "chat",
        requestText: "200 for something",
        chatContextText: "200 for something",
        directionContextText: "200 for something",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(outcome.kind).toBe("proposed");
      expect(outcome.action.tool).toBe("add_expense");
      expect(outcome.action.preview?.corrected).toContain("direction");
    });
  });

  it("asks Expense/Income when expense and income cues mix or are two-way", async () => {
    await withUser(async () => {
      for (const text of ["paid 200 after 300 cashback", "transferred 500 to Ravi"]) {
        let error: unknown = null;
        try {
          await actions.executeToolRequest({
            toolName: "add_expense",
            rawInput: { amount: 200, account: "HDFC Savings", category: "Other" },
            scopes: ["money:write"],
            source: "chat",
            requestText: text,
            chatContextText: text,
            directionContextText: text,
            tokenId: null,
            autoApply: false,
            now: NOW,
          });
        } catch (caught) {
          error = caught;
        }
        expect(error).toMatchObject({
          name: "AskRequiredError",
          askOptions: ["Expense", "Income"],
        });
      }
    });
  });

  it("never keeps add_income without an income cue", async () => {
    await withUser(async () => {
      const switched = await actions.executeToolRequest({
        toolName: "add_income",
        rawInput: { amount: 299, account: "HDFC Savings", category: "Other" },
        scopes: ["money:write"],
        source: "chat",
        requestText: "recharged my phone for 299",
        chatContextText: "recharged my phone for 299",
        directionContextText: "recharged my phone for 299",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(switched.kind).toBe("proposed");
      expect(switched.action.tool).toBe("add_expense");
      const income = await actions.executeToolRequest({
        toolName: "add_expense",
        rawInput: { amount: 5000, account: "HDFC Savings", category: "Other" },
        scopes: ["money:write"],
        source: "chat",
        requestText: "got 5000 rupees cashback on my order",
        chatContextText: "got 5000 rupees cashback on my order",
        directionContextText: "got 5000 rupees cashback on my order",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(income.kind).toBe("proposed");
      expect(income.action.tool).toBe("add_income");
    });
  });
});

describe("high amount confirmation and evidence guards", () => {
  it("asks once above 5 lakh expense / 50 lakh income and accepts a repeated amount", async () => {
    await withUser(async () => {
      const base = {
        toolName: "add_expense",
        rawInput: { amount: 500_001, account: "HDFC Savings", category: "Other" },
        scopes: ["money:write"] as const,
        source: "chat" as const,
        requestText: "spent 500001 on something",
        chatContextText: "spent 500001 on something",
        directionContextText: "spent 500001 on something",
        tokenId: null,
        autoApply: false,
        now: NOW,
      };
      let error: unknown = null;
      try {
        await actions.executeToolRequest(base);
      } catch (caught) {
        error = caught;
      }
      expect(error).toMatchObject({
        name: "AskRequiredError",
        askOptions: ["Yes, ₹5,00,001", "No, different amount"],
      });
      const repeated = await actions.executeToolRequest({ ...base, pendingAnswerText: "500001" });
      expect(repeated.kind).toBe("proposed");
      const atLimit = await actions.executeToolRequest({
        ...base,
        rawInput: { ...base.rawInput, amount: 500_000 },
        requestText: "spent 500000 on something",
        chatContextText: "spent 500000 on something",
        directionContextText: "spent 500000 on something",
      });
      expect(atLimit.kind).toBe("proposed");
      let incomeError: unknown = null;
      try {
        await actions.executeToolRequest({
          ...base,
          toolName: "add_income",
          rawInput: { ...base.rawInput, amount: 5_000_001 },
          requestText: "received 5000001 salary",
          chatContextText: "received 5000001 salary",
          directionContextText: "received 5000001 salary",
        });
      } catch (caught) {
        incomeError = caught;
      }
      expect(incomeError).toMatchObject({
        name: "AskRequiredError",
        askOptions: ["Yes, ₹50,00,001", "No, different amount"],
      });
    });
  });

  it("drops invented notes and repairs, never invents, task journal and win text", async () => {
    await withUser(async () => {
      const expense = await actions.executeToolRequest({
        toolName: "add_expense",
        rawInput: {
          amount: 300,
          account: "HDFC Savings",
          category: "Other",
          note: "Fancy invented note",
        },
        scopes: ["money:write"],
        source: "chat",
        requestText: "spent 300 on lunch",
        chatContextText: "spent 300 on lunch",
        directionContextText: "spent 300 on lunch",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(expense.kind).toBe("proposed");
      expect(expense.action.input.note).toBeUndefined();
      const task = await actions.executeToolRequest({
        toolName: "add_task",
        rawInput: { title: "Buy groceries tomorrow" },
        scopes: ["tasks:write"],
        source: "chat",
        requestText: "remind me to buy groceries tomorrow",
        chatContextText: "remind me to buy groceries tomorrow",
        directionContextText: "remind me to buy groceries tomorrow",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(task.kind).toBe("proposed");
      expect(task.action.tool).toBe("add_task");
      const journal = await actions.executeToolRequest({
        toolName: "add_journal",
        rawInput: { text: "Today was productive and calm" },
        scopes: ["journal:write"],
        source: "chat",
        requestText: "journal: today was productive",
        chatContextText: "journal: today was productive",
        directionContextText: "journal: today was productive",
        tokenId: null,
        autoApply: false,
        now: NOW,
      });
      expect(journal.kind).toBe("proposed");
      expect(String(journal.action.input.text).toLowerCase()).toContain("productive");
      expect(String(journal.action.input.text).toLowerCase()).not.toContain("calm");
    });
  });
});

describe("answer binding to pending ask_user", () => {
  it("binds a numbered answer to the pending account question and creates the proposal", async () => {
    await withUser(async () => {
      await accountsService.createAccount({
        name: "HDFC Current",
        type: "current",
        institution: "HDFC",
        openingBalancePaise: 0,
        openingDate: "2026-01-01",
        color: "blue",
        note: null,
      });
      const fake = scripted([
        toolResponse([
          {
            id: "c1",
            name: "ask_user",
            args: {
              question: "Which account should I use?",
              options: ["HDFC Savings", "HDFC Current"],
              field: "account",
            },
          },
        ]),
        (request) => {
          expect(request.system).toContain("pending question and answer");
          expect(request.system).toContain("spent 600 on dinner");
          expect(request.system).toContain("HDFC Current");
          return toolResponse([
            {
              id: "c2",
              name: "add_expense",
              args: { amount: 600, account: "HDFC Current", category: "Food" },
            },
          ]);
        },
        textResponse("Drafted the dinner expense. Waiting for confirmation."),
      ]);
      const turn1 = await loop.runAgentTurn({
        userText: "spent 600 on dinner",
        conversationId: "conv-answer-pending",
        now: NOW,
        provider: fake.provider,
      });
      expect(turn1.ok).toBe(true);
      if (!turn1.ok) return;
      expect(turn1.asks).toHaveLength(1);
      const rows = await messages.loadAgentMessages("conv-answer-pending");
      const askRow = rows[rows.length - 1];
      expect(askRow.metaJson).toMatchObject({
        pending: { request: "spent 600 on dinner", missing: ["account"] },
      });

      const turn2 = await loop.runAgentTurn({
        userText: "2",
        conversationId: "conv-answer-pending",
        now: new Date(NOW.getTime() + 10_000),
        provider: fake.provider,
      });
      expect(turn2.ok).toBe(true);
      if (!turn2.ok) return;
      expect(turn2.asks).toEqual([]);
      expect(turn2.proposalIds).toHaveLength(1);
      const action = await actions.getAgentAction(turn2.proposalIds[0], NOW);
      expect(action.input).toMatchObject({
        amount: 600,
        account: "HDFC Current",
        category: "Food",
      });
      expect(action.status).toBe("proposed");
    });
  });

  it("cancels cleanly on 'never mind' with no model call and no proposal", async () => {
    await withUser(async () => {
      await accountsService.createAccount({
        name: "HDFC Current",
        type: "current",
        institution: "HDFC",
        openingBalancePaise: 0,
        openingDate: "2026-01-01",
        color: "blue",
        note: null,
      });
      const fake = scripted([
        toolResponse([
          {
            id: "c1",
            name: "ask_user",
            args: {
              question: "Which account should I use?",
              options: ["HDFC Savings", "HDFC Current"],
              field: "account",
            },
          },
        ]),
      ]);
      const turn1 = await loop.runAgentTurn({
        userText: "spent 600 on dinner",
        conversationId: "conv-answer-cancel",
        now: NOW,
        provider: fake.provider,
      });
      expect(turn1.ok).toBe(true);
      const callsAfterAsk = fake.requests.length;
      const turn2 = await loop.runAgentTurn({
        userText: "never mind",
        conversationId: "conv-answer-cancel",
        now: new Date(NOW.getTime() + 10_000),
        provider: fake.provider,
      });
      expect(turn2.ok).toBe(true);
      if (!turn2.ok) return;
      expect(turn2.text).toContain("Cancelled");
      expect(turn2.proposalIds).toEqual([]);
      expect(turn2.asks).toEqual([]);
      expect(fake.requests.length).toBe(callsAfterAsk);
      const db = await context.getDb();
      expect(await db.select().from(schema.agentActions)).toHaveLength(0);
    });
  });
});
