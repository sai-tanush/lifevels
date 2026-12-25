import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-agent-actions-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "actions-test-session-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");
type ActionsModule = typeof import("./agent");
type AgentActionsModule = typeof import("@/server/agent/actions");
type MessagesModule = typeof import("@/server/agent/messages");
type AccountsService = typeof import("@/server/services/accounts");
type SchemaModule = typeof import("@/server/db/schema");
type ScopesModule = typeof import("@/lib/agent-scopes");

let context: ContextModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
let actions: ActionsModule;
let agentActions: AgentActionsModule;
let messages: MessagesModule;
let accountsService: AccountsService;
let schema: SchemaModule;
let scopes: ScopesModule;

const USER_A = "actions-user-a";
const USER_B = "actions-user-b";

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  systemClient.systemDb
    .insert(systemSchema.users)
    .values([
      {
        id: USER_A,
        email: "actions-a@example.com",
        dbPath: path.join(process.env.USERS_DIR!, `${USER_A}.db`),
        role: "member",
        status: "active",
      },
      {
        id: USER_B,
        email: "actions-b@example.com",
        dbPath: path.join(process.env.USERS_DIR!, `${USER_B}.db`),
        role: "member",
        status: "active",
      },
    ])
    .run();
  actions = await import("./agent");
  agentActions = await import("@/server/agent/actions");
  messages = await import("@/server/agent/messages");
  accountsService = await import("@/server/services/accounts");
  schema = await import("@/server/db/schema");
  scopes = await import("@/lib/agent-scopes");
});

beforeEach(async () => {
  for (const userId of [USER_A, USER_B]) {
    const userDb = context.openUserDb(userId);
    userDb.sqlite.exec(`
      delete from agent_actions;
      delete from agent_messages;
      delete from tasks;
      delete from transactions;
      delete from fin_accounts;
    `);
  }
  await context.runWithUserDb(context.openUserDb(USER_A), async () => {
    await accountsService.createAccount({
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

function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return context.runWithUserDb(context.openUserDb(userId), fn);
}

async function propose(userId: string, tool: string, input: Record<string, unknown>) {
  return asUser(userId, async () => {
    const outcome = await agentActions.executeToolRequest({
      toolName: tool,
      rawInput: input,
      scopes: scopes.AGENT_SCOPES,
      source: "chat",
      requestText: typeof input.title === "string" ? `add task ${input.title}` : "test",
      autoApply: false,
    });
    if (outcome.kind === "duplicate") throw new Error("unexpected duplicate");
    return outcome.action;
  });
}

describe("agent server actions", () => {
  it("applies, undoes and rejects proposals and re-checks the signed-in user", async () => {
    const appliedProposal = await propose(USER_A, "add_task", { title: "Call bank" });
    const rejectedProposal = await propose(USER_A, "add_task", { title: "Ignore me" });

    const applied = await asUser(USER_A, () => actions.applyProposal(appliedProposal.id));
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.action.status).toBe("applied");
    expect(applied.action.canUndo).toBe(true);

    const undone = await asUser(USER_A, () => actions.undoAction(appliedProposal.id));
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.action.status).toBe("undone");

    const rejected = await asUser(USER_A, () => actions.rejectProposal(rejectedProposal.id));
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    expect(rejected.action.status).toBe("rejected");

    // User B's database has no such proposal: ownership is enforced by the user DB.
    const otherUser = await propose(USER_A, "add_task", { title: "Only A" });
    const stolen = await asUser(USER_B, () => actions.applyProposal(otherUser.id));
    expect(stolen).toEqual({ ok: false, error: "That agent action no longer exists." });
    const stillProposed = await asUser(USER_A, () => agentActions.getAgentAction(otherUser.id));
    expect(stillProposed.status).toBe("proposed");
  });

  it("applies all selected proposals and reports failures without throwing", async () => {
    const first = await propose(USER_A, "add_task", { title: "Task one" });
    const second = await propose(USER_A, "add_task", { title: "Task two" });
    const result = await asUser(USER_A, () =>
      actions.applyAll([first.id, second.id, "missing-id"]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.applied.sort()).toEqual([first.id, second.id].sort());
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].id).toBe("missing-id");
    const db = await asUser(USER_A, () => context.getDb());
    const tasks = await db.select().from(schema.tasks);
    expect(tasks.map((task) => task.title).sort()).toEqual(["Task one", "Task two"]);
  });

  it("edits a proposal with fresh validation and preview before applying", async () => {
    const created = await propose(USER_A, "add_task", { title: "Old title", priority: "low" });
    const updated = await asUser(USER_A, () =>
      actions.updateProposalInput({
        id: created.id,
        input: { title: "New title", dueDate: "tomorrow", priority: "high" },
      }),
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.action.preview?.title).toBe("Add task: New title");
    expect(updated.action.input).toMatchObject({ title: "New title", priority: "high" });

    const invalid = await asUser(USER_A, () =>
      actions.updateProposalInput({ id: created.id, input: { title: "" } }),
    );
    expect(invalid.ok).toBe(false);

    const applied = await asUser(USER_A, () => actions.applyProposal(created.id));
    expect(applied.ok).toBe(true);
    const db = await asUser(USER_A, () => context.getDb());
    const tasks = await db.select().from(schema.tasks);
    expect(tasks[0].title).toBe("New title");
    expect(tasks[0].priority).toBe("high");
  });

  it("keeps assumed tags for unchanged fields and clears them when that field is edited", async () => {
    const id = "actions-assumed-edit";
    await asUser(USER_A, async () => {
      const db = await context.getDb();
      await db.insert(schema.agentActions).values({
        id,
        source: "chat",
        tool: "add_expense",
        inputJson: {
          amount: 300,
          account: "HDFC Savings",
          category: "Food",
          date: "2027-06-01",
          note: "Lunch",
        },
        previewJson: {
          title: "Add expense: ₹300.00",
          lines: [
            "Amount: ₹300.00",
            "Account: HDFC Savings",
            "Category: Food (assumed)",
            "Date: 2027-06-01",
          ],
          risk: "money",
          assumed: ["category"],
        },
        status: "proposed",
        fingerprint: id,
        createdAt: new Date(),
      });
    });
    const [first] = await asUser(USER_A, async () => {
      const db = await context.getDb();
      return db.select().from(schema.agentActions);
    });
    expect(first?.id).toBe(id);

    const amountChanged = await asUser(USER_A, () =>
      actions.updateProposalInput({
        id,
        input: {
          amount: 350,
          account: "HDFC Savings",
          category: "Food",
          date: "2027-06-01",
          note: "Lunch",
        },
      }),
    );
    expect(amountChanged.ok).toBe(true);
    if (!amountChanged.ok) return;
    expect(amountChanged.action.preview?.lines).toContain("Category: Food (assumed)");
    expect(amountChanged.action.preview?.assumed).toEqual(["category"]);

    const categoryChanged = await asUser(USER_A, () =>
      actions.updateProposalInput({
        id,
        input: {
          amount: 350,
          account: "HDFC Savings",
          category: "Groceries",
          date: "2027-06-01",
          note: "Lunch",
        },
      }),
    );
    expect(categoryChanged.ok).toBe(true);
    if (!categoryChanged.ok) return;
    expect(categoryChanged.action.preview?.assumed).toBeUndefined();
    expect(
      (categoryChanged.action.preview?.lines ?? []).some((line) => line.includes("(assumed)")),
    ).toBe(false);
  });

  it("aborts only a valid conversation turn for the signed-in user", async () => {
    const idle = await asUser(USER_A, () => actions.abortAgentTurn("conv-abort-1"));
    expect(idle).toEqual({ ok: true, stopped: false });
    const invalid = await asUser(USER_A, () => actions.abortAgentTurn("bad id!"));
    expect(invalid.ok).toBe(false);
  });

  it("loads and clears a conversation and returns a setup error when no model is configured", async () => {
    const sent = await asUser(USER_A, () =>
      actions.sendAgentMessage({ conversationId: "conv-actions-1", text: "hello" }),
    );
    expect(sent).toMatchObject({ ok: false, code: "not_configured" });

    await asUser(USER_A, async () => {
      await messages.appendAgentMessage({
        conversationId: "conv-actions-1",
        role: "assistant",
        content: "Hi",
      });
    });
    const state = await asUser(USER_A, () => actions.getAgentChatState("conv-actions-1"));
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.settings.configured).toBe(false);
    expect(state.conversation.messages).toHaveLength(1);

    const loaded = await asUser(USER_A, () => actions.loadAgentConversation("conv-actions-1"));
    expect(loaded.ok).toBe(true);

    const cleared = await asUser(USER_A, () => actions.clearAgentChat("conv-actions-1"));
    expect(cleared).toEqual({ ok: true });
    const empty = await asUser(USER_A, () => actions.loadAgentConversation("conv-actions-1"));
    expect(empty.ok && empty.conversation.messages).toHaveLength(0);
  });
});
