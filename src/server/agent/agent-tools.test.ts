import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-agent-tools-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type ActionsModule = typeof import("./actions");
type RegistryModule = typeof import("./registry");
type ToolsModule = typeof import("./tools");
type ErrorsModule = typeof import("./errors");
type TaskService = typeof import("@/server/services/tasks");
type DailyService = typeof import("@/server/services/daily");
type FinanceService = typeof import("@/server/services/finance");
type AccountService = typeof import("@/server/services/accounts");
type TrackerService = typeof import("@/server/services/trackers");
type GymService = typeof import("@/server/services/gym");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");

let context: ContextModule;
let actions: ActionsModule;
let registry: RegistryModule;
let tools: ToolsModule;
let errors: ErrorsModule;
let taskService: TaskService;
let dailyService: DailyService;
let financeService: FinanceService;
let accountService: AccountService;
let trackerService: TrackerService;
let gymService: GymService;
let systemClient: SystemClient;
let systemSchema: SystemSchema;

const USER_A = "agent-user-a";
const USER_B = "agent-user-b";
const T0 = new Date("2027-05-10T10:00:00.000Z");

function asUser<T>(userId: string, fn: () => Promise<T> | T): Promise<T> | T {
  return context.runWithUserDb(context.openUserDb(userId), fn);
}

function call(
  userId: string,
  toolName: string,
  rawInput: unknown,
  options: {
    scopes?: readonly string[];
    now?: Date;
    force?: boolean;
    autoApply?: boolean;
    requestText?: string;
    source?: "api" | "chat" | "mcp";
  } = {},
) {
  return asUser(userId, () =>
    actions.executeToolRequest({
      toolName,
      rawInput,
      scopes: options.scopes ?? registry.ALL_AGENT_SCOPES,
      source: options.source ?? "api",
      requestText: options.requestText ?? null,
      tokenId: null,
      force: options.force,
      autoApply: options.autoApply,
      now: options.now ?? T0,
    }),
  );
}

async function proposeAndApply(
  userId: string,
  toolName: string,
  input: unknown,
  now: Date = T0,
) {
  const proposed = await call(userId, toolName, input, { now });
  expect(proposed.kind).toBe("proposed");
  if (proposed.kind !== "proposed") throw new Error("expected proposal");
  const applied = await asUser(userId, () => actions.applyAgentAction(proposed.action.id, { now }));
  return { proposed: proposed.action, applied };
}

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
        email: "agent-a@example.com",
        dbPath: path.join(process.env.USERS_DIR!, `${USER_A}.db`),
        role: "member",
        status: "active",
      },
      {
        id: USER_B,
        email: "agent-b@example.com",
        dbPath: path.join(process.env.USERS_DIR!, `${USER_B}.db`),
        role: "member",
        status: "active",
      },
    ])
    .run();
  actions = await import("./actions");
  registry = await import("./registry");
  tools = await import("./tools");
  errors = await import("./errors");
  taskService = await import("@/server/services/tasks");
  dailyService = await import("@/server/services/daily");
  financeService = await import("@/server/services/finance");
  accountService = await import("@/server/services/accounts");
  trackerService = await import("@/server/services/trackers");
  gymService = await import("@/server/services/gym");

  await asUser(USER_A, () =>
    accountService.createAccount({
      name: "HDFC Savings",
      type: "savings",
      institution: "HDFC",
      openingBalancePaise: 100000,
      openingDate: "2027-01-01",
      color: "gray",
      note: null,
    }),
  );
  await asUser(USER_B, () =>
    accountService.createAccount({
      name: "B Account",
      type: "savings",
      institution: null,
      openingBalancePaise: 0,
      openingDate: "2027-01-01",
      color: "gray",
      note: null,
    }),
  );
  context.openUserDb(USER_A).sqlite.exec(`
    insert into trackers (id, name, kind, unit, target_value) values
      ('test-meditation', 'Meditation', 'bool', '', 1),
      ('test-reading', 'Reading', 'count', 'pages', 20);
  `);
});

beforeEach(() => {
  for (const userId of [USER_A, USER_B]) {
    const sqlite = context.openUserDb(userId).sqlite;
    for (const table of [
      "agent_actions",
      "tasks",
      "daily_entries",
      "wins",
      "tracker_logs",
      "transactions",
      "xp_events",
    ]) {
      sqlite.prepare(`delete from ${table}`).run();
    }
  }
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

describe("registry and scopes", () => {
  it("registers only the exact v1 allowlist", () => {
    const names = tools.listTools().map((tool) => tool.name).sort();
    expect(names).toEqual([...tools.AGENT_TOOL_NAMES].sort());
    expect(names).toEqual(
      [
        "add_expense",
        "add_income",
        "add_journal",
        "add_task",
        "add_win",
        "ask_user",
        "complete_task",
        "get_month_summary",
        "list_accounts",
        "list_categories",
        "list_habits",
        "list_tasks",
        "list_today",
        "list_workouts_recent",
        "log_habit",
        "log_workout",
        "reschedule_task",
        "update_proposal",
      ].sort(),
    );
    for (const tool of tools.listTools()) {
      expect(tool.description.length).toBeGreaterThan(10);
      expect(["read", "write", "money"]).toContain(tool.risk);
      const json = registry.toolJsonSchema(tool);
      expect(json.type).toBe("object");
      if (tool.risk === "money") {
        expect(registry.toolRequiredScopes(tool)).toEqual(["money:write"]);
      }
    }
  });

  it("keeps chat-only tools out of scoped API tool lists and refuses them through executeToolRequest", async () => {
    for (const name of tools.CHAT_ONLY_TOOL_NAMES) {
      expect(tools.listToolsForScopes(registry.ALL_AGENT_SCOPES).map((tool) => tool.name)).not.toContain(
        name,
      );
      await expect(
        call(USER_A, name, { question: "x", id: "x", changes: {} }),
      ).rejects.toMatchObject({ status: 404 });
    }
  });

  it("rejects every domain tool when none of its required scopes are granted", async () => {
    for (const tool of tools.listTools().filter((entry) => !entry.chatOnly)) {
      const required = registry.toolRequiredScopes(tool) as readonly string[];
      const granted = registry.AGENT_SCOPES.filter((scope) => !required.includes(scope));
      await expect(
        call(USER_A, tool.name, {}, { scopes: granted }),
      ).rejects.toMatchObject({ status: 403, code: "forbidden" });
    }
  });

  it("never auto-applies a money tool or applies by a token without auto-apply", async () => {
    const autoMoney = await call(
      USER_A,
      "add_expense",
      { amount: 120, account: "HDFC Savings", category: "Food" },
      { autoApply: true },
    );
    expect(autoMoney.kind).toBe("proposed");
    const rows = await asUser(USER_A, () => financeService.listTransactions({}));
    expect(rows).toHaveLength(0);

    const autoWrite = await call(
      USER_A,
      "add_task",
      { title: "Auto written" },
      { autoApply: true },
    );
    expect(autoWrite.kind).toBe("applied");
    const tasks = await asUser(USER_A, () => taskService.listTasks({}));
    expect(tasks.map((task) => task.title)).toEqual(["Auto written"]);
  });
});

describe("read tools", () => {
  it("returns today, tasks, habits, accounts, categories, summary and workouts", async () => {
    await proposeAndApply(USER_A, "add_task", { title: "Ship report", dueDate: "today" });
    await proposeAndApply(USER_A, "log_habit", { habit: "Meditation" });
    await proposeAndApply(USER_A, "add_journal", { text: "Focused morning." });
    await proposeAndApply(USER_A, "add_expense", {
      amount: 250.5,
      account: "HDFC Savings",
      category: "Food",
      note: "Lunch",
    });

    const today = await call(USER_A, "list_today", {});
    expect(today.kind).toBe("applied");
    const result = today.action.result as Record<string, unknown>;
    expect(result.date).toBe("2027-05-10");
    expect(result.spend).toMatchObject({ todayPaise: 25050, todayRupees: 250.5, transactionCount: 1 });
    expect((result.tasks as Array<{ title: string }>).map((task) => task.title)).toContain("Ship report");
    expect(
      (result.habits as Array<{ name: string; loggedToday: boolean }>).find(
        (habit) => habit.name === "Meditation",
      ),
    ).toMatchObject({ name: "Meditation", loggedToday: true });
    expect(result.journal).toMatchObject({ written: true });

    const tasks = await call(USER_A, "list_tasks", { search: "ship" });
    expect((tasks.action.result as { count: number }).count).toBe(1);
    const overdue = await call(USER_A, "list_tasks", { overdue: true });
    expect((overdue.action.result as { count: number }).count).toBe(0);

    const habits = await call(USER_A, "list_habits", {});
    expect((habits.action.result as { habits: unknown[] }).habits.length).toBeGreaterThan(0);

    const accounts = await call(USER_A, "list_accounts", {});
    expect((accounts.action.result as { accounts: Array<{ name: string }> }).accounts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "HDFC Savings", balancePaise: 100000 - 25050 }),
      ]),
    );

    const categories = await call(USER_A, "list_categories", { type: "expense" });
    const categoryRows = (categories.action.result as { categories: Array<{ name: string; type: string }> }).categories;
    expect(categoryRows.some((row) => row.name === "Food")).toBe(true);
    expect(categoryRows.every((row) => row.type === "expense")).toBe(true);

    const summary = await call(USER_A, "get_month_summary", { month: "2027-05" });
    expect(summary.action.result).toMatchObject({
      month: "2027-05",
      incomePaise: 0,
      expensePaise: 25050,
      netPaise: -25050,
      txCount: 1,
    });

    const workouts = await call(USER_A, "list_workouts_recent", { limit: 5 });
    expect(workouts.action.result).toEqual({ workouts: [] });
  });
});

describe("list_today scope filtering", () => {
  it("returns only sections allowed by the token scopes and lists omitted areas", async () => {
    await proposeAndApply(USER_A, "add_task", { title: "Scoped today task", dueDate: "today" });
    await proposeAndApply(USER_A, "log_habit", { habit: "Meditation" });
    await proposeAndApply(USER_A, "add_expense", {
      amount: 50,
      account: "HDFC Savings",
      category: "Food",
    });

    const tasksOnly = await call(USER_A, "list_today", {}, { scopes: ["tasks:read"] });
    expect(tasksOnly.kind).toBe("applied");
    const tasksResult = tasksOnly.action.result as Record<string, unknown>;
    expect(tasksResult.tasks).toEqual(
      expect.arrayContaining([expect.objectContaining({ title: "Scoped today task" })]),
    );
    expect(tasksResult.omitted).toEqual(["habits", "journal", "money"]);
    expect(tasksResult).not.toHaveProperty("habits");
    expect(tasksResult).not.toHaveProperty("journal");
    expect(tasksResult).not.toHaveProperty("spend");

    const moneyOnly = await call(USER_A, "list_today", {}, { scopes: ["money:read"] });
    const moneyResult = moneyOnly.action.result as Record<string, unknown>;
    expect(moneyResult.spend).toMatchObject({ todayPaise: 5000 });
    expect(moneyResult.omitted).toEqual(["tasks", "habits", "journal"]);
    expect(moneyResult).not.toHaveProperty("tasks");
    expect(moneyResult).not.toHaveProperty("habits");

    const all = await call(USER_A, "list_today", {});
    expect((all.action.result as { omitted: string[] }).omitted).toEqual([]);
    expect(all.action.result).toHaveProperty("spend");
  });
});

describe("read tool audit summaries", () => {
  it("stores only a count and tool name for read tools and returns the full result", async () => {
    await proposeAndApply(USER_A, "add_task", { title: "Private read result title" });
    const outcome = await call(USER_A, "list_tasks", { search: "Private" });
    expect(outcome.kind).toBe("applied");
    expect(
      (outcome.action.result as { tasks: Array<{ title: string }> }).tasks[0].title,
    ).toBe("Private read result title");
    const row = await asUser(USER_A, () => actions.getAgentActionRow(outcome.action.id));
    expect(row?.resultJson).toEqual({ tool: "list_tasks", count: 1 });
    expect(JSON.stringify(row?.resultJson)).not.toContain("Private read result title");
    const stored = await asUser(USER_A, () => actions.getAgentAction(outcome.action.id));
    expect(stored.result).toEqual({ tool: "list_tasks", count: 1 });
  });
});

describe("task tools", () => {
  it("proposes before writing, applies, completes, reschedules and undoes", async () => {
    const proposed = await call(USER_A, "add_task", {
      title: "Renew passport",
      dueDate: "tomorrow",
      priority: "high",
    });
    expect(proposed.kind).toBe("proposed");
    expect(proposed.action.preview).toMatchObject({
      title: "Add task: Renew passport",
      risk: "write",
    });
    expect(proposed.action.preview?.lines).toEqual(
      expect.arrayContaining(["Due: 2027-05-11", "Priority: high"]),
    );
    expect(
      await asUser(USER_A, () => taskService.listTasks({})),
    ).toHaveLength(0);

    const applied = await asUser(USER_A, () =>
      actions.applyAgentAction(proposed.action.id, { now: T0 }),
    );
    expect(applied.status).toBe("applied");
    const taskId = (applied.result as { id: string }).id;
    const tasks = await asUser(USER_A, () => taskService.listTasks({}));
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ id: taskId, title: "Renew passport", dueDate: "2027-05-11" });

    const completed = await proposeAndApply(USER_A, "complete_task", { task: "renew passport" });
    expect(completed.applied.result).toMatchObject({ id: taskId, status: "done" });
    expect(
      (await asUser(USER_A, () => taskService.listTasks({})))[0].status,
    ).toBe("done");

    await asUser(USER_A, () => actions.undoAgentAction(completed.proposed.id, { now: T0 }));
    expect(
      (await asUser(USER_A, () => taskService.listTasks({})))[0].status,
    ).toBe("todo");

    const rescheduled = await proposeAndApply(USER_A, "reschedule_task", {
      task: "Renew passport",
      dueDate: "today",
    });
    expect(rescheduled.applied.result).toMatchObject({
      previousDueDate: "2027-05-11",
      dueDate: "2027-05-10",
    });
    expect(
      (await asUser(USER_A, () => taskService.listTasks({})))[0].dueDate,
    ).toBe("2027-05-10");

    await asUser(USER_A, () => actions.undoAgentAction(rescheduled.proposed.id, { now: T0 }));
    expect(
      (await asUser(USER_A, () => taskService.listTasks({})))[0].dueDate,
    ).toBe("2027-05-11");

    // Undoing add_task removes it through the same delete path as the UI.
    await asUser(USER_A, () => actions.undoAgentAction(proposed.action.id, { now: T0 }));
    expect(await asUser(USER_A, () => taskService.listTasks({}))).toHaveLength(0);
  });

  it("reports ambiguous task titles with candidates instead of guessing", async () => {
    await proposeAndApply(USER_A, "add_task", { title: "Call mom" });
    await proposeAndApply(USER_A, "add_task", { title: "Call dad" });
    await expect(
      call(USER_A, "complete_task", { task: "Call" }),
    ).rejects.toBeInstanceOf(errors.AmbiguousError);
    try {
      await call(USER_A, "complete_task", { task: "Call" });
    } catch (error) {
      const ambiguous = error as InstanceType<typeof errors.AmbiguousError>;
      expect(ambiguous.candidates.map((candidate) => candidate.label).sort()).toEqual([
        "Call dad (todo)",
        "Call mom (todo)",
      ]);
    }
    await expect(call(USER_A, "complete_task", { task: "call mom" })).resolves.toMatchObject({
      kind: "proposed",
    });
    await expect(call(USER_A, "complete_task", { task: "Call grandma" })).rejects.toThrow(
      /Close matches/,
    );
  });

  it("re-validates stored input on apply and marks the action failed", async () => {
    await proposeAndApply(USER_A, "add_task", { title: "Temporary task" });
    const proposal = await call(USER_A, "complete_task", { task: "Temporary task" });
    expect(proposal.kind).toBe("proposed");
    const task = (await asUser(USER_A, () => taskService.listTasks({})))[0];
    await asUser(USER_A, () => taskService.deleteTask(task.id));
    await expect(
      asUser(USER_A, () => actions.applyAgentAction(proposal.action.id, { now: T0 })),
    ).rejects.toThrow(/No task matches/);
    const row = await asUser(USER_A, () => actions.getAgentActionRow(proposal.action.id));
    expect(row?.status).toBe("failed");
    expect(row?.resultJson).toMatchObject({ error: expect.stringMatching(/No task matches/) });
  });

  it("validates task input and date tokens", async () => {
    await expect(call(USER_A, "add_task", { title: "   " })).rejects.toMatchObject({
      status: 400,
      code: "invalid_input",
    });
    await expect(call(USER_A, "list_tasks", { dueDate: "not-a-date" })).rejects.toThrow(
      /valid dueDate/,
    );
    await expect(
      call(USER_A, "reschedule_task", { task: "Anything", dueDate: "" }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("habit, journal and win tools", () => {
  it("logs a habit, restores the previous value on undo and validates yes/no values", async () => {
    const proposed = await call(USER_A, "log_habit", { habit: "meditation", value: 1 });
    expect(proposed.kind).toBe("proposed");
    expect(proposed.action.preview?.lines).toEqual(
      expect.arrayContaining(["Habit: Meditation", "Value: 1", "Date: 2027-05-10"]),
    );
    await asUser(USER_A, () => actions.applyAgentAction(proposed.action.id, { now: T0 }));
    const overview = await asUser(USER_A, () => trackerService.getTrackersOverview("2027-05-10"));
    expect(overview.find((row) => row.name === "Meditation")?.loggedToday).toBe(true);

    await asUser(USER_A, () => actions.undoAgentAction(proposed.action.id, { now: T0 }));
    const afterUndo = await asUser(USER_A, () => trackerService.getTrackersOverview("2027-05-10"));
    expect(afterUndo.find((row) => row.name === "Meditation")?.loggedToday).toBe(false);

    await expect(
      call(USER_A, "log_habit", { habit: "Meditation", value: 2 }),
    ).rejects.toThrow(/1 or 0/);
    await expect(call(USER_A, "log_habit", { habit: "Unknown habit" })).rejects.toThrow(
      /No habit matches/,
    );

    // Previous value is restored on undo (2 -> 5 -> undo brings back 2).
    await proposeAndApply(USER_A, "log_habit", { habit: "Reading", value: 2 });
    const second = await proposeAndApply(USER_A, "log_habit", { habit: "Reading", value: 5 });
    await asUser(USER_A, () => actions.undoAgentAction(second.proposed.id, { now: T0 }));
    const overview2 = await asUser(USER_A, () => trackerService.getTrackersOverview("2027-05-10"));
    expect(overview2.find((row) => row.name === "Reading")?.todayTotal).toBe(2);
  });

  it("appends to today's journal and never overwrites, and undoes cleanly", async () => {
    const first = await proposeAndApply(USER_A, "add_journal", { text: "First paragraph." });
    let day = await asUser(USER_A, () => dailyService.getDailyPageData("2027-05-10"));
    expect(day.entry?.journal).toBe("First paragraph.");

    const second = await proposeAndApply(USER_A, "add_journal", { text: "Second paragraph." });
    day = await asUser(USER_A, () => dailyService.getDailyPageData("2027-05-10"));
    expect(day.entry?.journal).toBe("First paragraph.\n\nSecond paragraph.");

    await asUser(USER_A, () => actions.undoAgentAction(second.proposed.id, { now: T0 }));
    day = await asUser(USER_A, () => dailyService.getDailyPageData("2027-05-10"));
    expect(day.entry?.journal).toBe("First paragraph.");

    await asUser(USER_A, () => actions.undoAgentAction(first.proposed.id, { now: T0 }));
    day = await asUser(USER_A, () => dailyService.getDailyPageData("2027-05-10"));
    expect(day.entry?.journal).toBeNull();
  });

  it("adds a win and removes it on undo", async () => {
    const win = await proposeAndApply(USER_A, "add_win", { text: "Did the hard thing." });
    let day = await asUser(USER_A, () => dailyService.getDailyPageData("2027-05-10"));
    expect(day.wins.map((row) => row.text)).toEqual(["Did the hard thing."]);
    await asUser(USER_A, () => actions.undoAgentAction(win.proposed.id, { now: T0 }));
    day = await asUser(USER_A, () => dailyService.getDailyPageData("2027-05-10"));
    expect(day.wins).toHaveLength(0);
  });
});

describe("finance tools", () => {
  it("converts rupee amounts to paise once and handles expense and income with undo", async () => {
    const proposed = await call(USER_A, "add_expense", {
      amount: 1234.56,
      account: "HDFC Savings",
      category: "Food",
      date: "today",
      note: "Dinner",
    });
    expect(proposed.kind).toBe("proposed");
    expect(proposed.action.preview).toMatchObject({
      title: "Add expense: ₹1,234.56",
      risk: "money",
    });
    expect(proposed.action.preview?.lines).toEqual(
      expect.arrayContaining(["Account: HDFC Savings", "Category: Food", "Date: 2027-05-10"]),
    );
    expect(await asUser(USER_A, () => financeService.listTransactions({}))).toHaveLength(0);

    const applied = await asUser(USER_A, () =>
      actions.applyAgentAction(proposed.action.id, { now: T0 }),
    );
    expect(applied.result).toMatchObject({
      type: "expense",
      amountPaise: 123456,
      amountRupees: 1234.56,
      account: "HDFC Savings",
      category: "Food",
    });
    const rows = await asUser(USER_A, () => financeService.listTransactions({}));
    expect(rows).toHaveLength(1);
    expect(rows[0].amountPaise).toBe(123456);

    const income = await proposeAndApply(USER_A, "add_income", {
      amount: 5000,
      account: "HDFC Savings",
      category: "Salary",
    });
    expect(income.applied.result).toMatchObject({ type: "income", amountPaise: 500000 });
    const summary = await asUser(USER_A, () => financeService.getMonthSummary("2027-05"));
    expect(summary).toMatchObject({ income: 500000, expense: 123456, net: 376544 });

    await asUser(USER_A, () => actions.undoAgentAction(income.proposed.id, { now: T0 }));
    await asUser(USER_A, () => actions.undoAgentAction(proposed.action.id, { now: T0 }));
    expect(await asUser(USER_A, () => financeService.listTransactions({}))).toHaveLength(0);
  });

  it("validates amounts, months and ambiguous names", async () => {
    for (const amount of [0, -5, 12.345, 10000000.01]) {
      await expect(
        call(USER_A, "add_expense", {
          amount,
          account: "HDFC Savings",
          category: "Food",
        }),
      ).rejects.toMatchObject({ status: 400 });
    }
    await expect(call(USER_A, "get_month_summary", { month: "2027-5" })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      call(USER_A, "add_expense", {
        amount: 10,
        account: "HDFC Savings",
        category: "Salary",
      }),
    ).rejects.toThrow(/No category matches/);

    const wallet = await asUser(USER_A, () =>
      accountService.createAccount({
        name: "HDFC Wallet",
        type: "wallet",
        institution: "HDFC",
        openingBalancePaise: 0,
        openingDate: "2027-01-01",
        color: "gray",
        note: null,
      }),
    );
    try {
      await expect(
        call(USER_A, "add_expense", {
          amount: 10,
          account: "HDFC",
          category: "Food",
        }),
      ).rejects.toBeInstanceOf(errors.AmbiguousError);
    } finally {
      await asUser(USER_A, () => accountService.deleteAccount(wallet.id));
    }
  });
});

describe("gym tools", () => {
  it("logs a workout through the gym service so XP applies, resolves names case-insensitively and never auto-creates", async () => {
    const before = await asUser(USER_A, () => gymService.listExercises());
    await expect(
      call(USER_A, "log_workout", { exercise: "Bench Pres", sets: [{ reps: 5, weightKg: 60 }] }),
    ).rejects.toThrow(/Bench Press/);
    const after = await asUser(USER_A, () => gymService.listExercises());
    expect(after.length).toBe(before.length);

    await expect(
      call(USER_A, "log_workout", { exercise: "Bench Press", sets: [] }),
    ).rejects.toMatchObject({ status: 400 });

    const proposed = await call(USER_A, "log_workout", {
      exercise: "bench press",
      sets: [
        { reps: 8, weightKg: 40 },
        { reps: 6, weightKg: 45 },
      ],
    });
    expect(proposed.kind).toBe("proposed");
    expect(proposed.action.preview?.title).toBe("Log workout: Bench Press");
    expect(proposed.action.preview?.lines).toEqual(
      expect.arrayContaining(["Sets: 8 × 40 kg, 6 × 45 kg"]),
    );

    const applied = await asUser(USER_A, () =>
      actions.applyAgentAction(proposed.action.id, { now: T0 }),
    );
    expect(applied.result).toMatchObject({
      exercise: "Bench Press",
      sets: 2,
      volumeKg: 590,
    });
    expect((applied.result as { xpTotal: number }).xpTotal).toBeGreaterThan(0);

    const recent = await call(USER_A, "list_workouts_recent", { limit: 5 });
    expect((recent.action.result as { workouts: unknown[] }).workouts).toHaveLength(1);

    await expect(
      asUser(USER_A, () => actions.undoAgentAction(proposed.action.id, { now: T0 })),
    ).rejects.toMatchObject({ status: 409, code: "not_undoable" });
  });
});

describe("proposals, fingerprints, undo window and isolation", () => {
  it("truncates request text to 500 chars and stores preview, result and audit fields", async () => {
    const long = "x".repeat(900);
    const proposed = await call(
      USER_A,
      "add_task",
      { title: "Audit row" },
      { requestText: long, source: "mcp" },
    );
    expect(proposed.kind).toBe("proposed");
    const row = await asUser(USER_A, () => actions.getAgentActionRow(proposed.action.id));
    expect(row?.requestText?.length).toBe(500);
    expect(row?.source).toBe("mcp");
    expect(row?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(row?.appliedAt).toBeNull();
  });

  it("blocks duplicates for 10 minutes with duplicateOf unless force is true", async () => {
    const first = await call(USER_A, "add_task", { title: "Duplicate me" });
    expect(first.kind).toBe("proposed");
    const second = await call(USER_A, "add_task", { title: "Duplicate me" }, { now: new Date(T0.getTime() + 60_000) });
    expect(second.kind).toBe("duplicate");
    if (second.kind === "duplicate") expect(second.duplicateOf).toBe(first.action.id);

    const forced = await call(USER_A, "add_task", { title: "Duplicate me" }, { force: true });
    expect(forced.kind).toBe("proposed");

    const different = await call(USER_A, "add_task", { title: "Different task" });
    expect(different.kind).toBe("proposed");

    const later = await call(
      USER_A,
      "add_task",
      { title: "Duplicate me" },
      { now: new Date(T0.getTime() + 11 * 60_000) },
    );
    expect(later.kind).toBe("proposed");
  });

  it("only allows undo for 24 hours after apply and refuses non-applied states", async () => {
    const proposed = await call(USER_A, "add_task", { title: "Late undo" });
    if (proposed.kind !== "proposed") throw new Error("expected proposal");
    await asUser(USER_A, () => actions.rejectAgentAction(proposed.action.id, { now: T0 }));
    await expect(
      asUser(USER_A, () => actions.applyAgentAction(proposed.action.id, { now: T0 })),
    ).rejects.toMatchObject({ status: 409 });

    const second = await proposeAndApply(USER_A, "add_task", { title: "Late undo 2" });
    await expect(
      asUser(USER_A, () =>
        actions.undoAgentAction(second.proposed.id, {
          now: new Date(T0.getTime() + 25 * 60 * 60 * 1000),
        }),
      ),
    ).rejects.toMatchObject({ status: 409, code: "undo_window" });
  });

  it("keeps user A and user B data isolated in separate databases", async () => {
    const secret = await proposeAndApply(USER_A, "add_task", { title: "Only A can see this" });
    const listedB = await call(USER_B, "list_tasks", {});
    expect((listedB.action.result as { tasks: unknown[] }).tasks).toEqual([]);
    await expect(
      call(USER_B, "complete_task", { task: "Only A can see this" }),
    ).rejects.toThrow(/No task matches/);
    await expect(
      asUser(USER_B, () => actions.applyAgentAction(secret.proposed.id, { now: T0 })),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      asUser(USER_B, () => actions.getAgentAction(secret.proposed.id)),
    ).rejects.toMatchObject({ status: 404 });

    const taskB = await proposeAndApply(USER_B, "add_task", { title: "Only B task" });
    expect(taskB.applied.status).toBe("applied");
    const listedA = await asUser(USER_A, () => taskService.listTasks({}));
    expect(listedA.map((task) => task.title)).toEqual(["Only A can see this"]);
  });

  it("applies and undoes a money proposal at most once under concurrent requests", async () => {
    const proposed = await call(USER_A, "add_expense", {
      amount: 321,
      account: "HDFC Savings",
      category: "Food",
      note: "Race expense",
    });
    if (proposed.kind !== "proposed") throw new Error("expected proposal");
    const id = proposed.action.id;

    const applyResults = await Promise.allSettled([
      asUser(USER_A, () => actions.applyAgentAction(id, { now: T0 })),
      asUser(USER_A, () => actions.applyAgentAction(id, { now: T0 })),
    ]);
    expect(applyResults.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const applyRejected = applyResults.filter((result) => result.status === "rejected");
    expect(applyRejected).toHaveLength(1);
    if (applyRejected[0]?.status === "rejected") {
      expect(applyRejected[0].reason).toMatchObject({ status: 409 });
    }
    let rows = await asUser(USER_A, () => financeService.listTransactions({}));
    expect(rows).toHaveLength(1);
    expect(rows[0].note).toBe("Race expense");

    const undoResults = await Promise.allSettled([
      asUser(USER_A, () => actions.undoAgentAction(id, { now: T0 })),
      asUser(USER_A, () => actions.undoAgentAction(id, { now: T0 })),
    ]);
    expect(undoResults.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const undoRejected = undoResults.filter((result) => result.status === "rejected");
    expect(undoRejected).toHaveLength(1);
    if (undoRejected[0]?.status === "rejected") {
      expect(undoRejected[0].reason).toMatchObject({ status: 409 });
    }
    rows = await asUser(USER_A, () => financeService.listTransactions({}));
    expect(rows).toHaveLength(0);
    const row = await asUser(USER_A, () => actions.getAgentActionRow(id));
    expect(row?.status).toBe("undone");
  });

  it("prevents two concurrent auto-apply write calls from executing twice", async () => {
    const results = await Promise.all([
      call(USER_A, "add_task", { title: "Concurrent auto task" }, { autoApply: true }),
      call(USER_A, "add_task", { title: "Concurrent auto task" }, { autoApply: true }),
    ]);
    expect(results.filter((result) => result.kind === "applied")).toHaveLength(1);
    expect(results.filter((result) => result.kind === "duplicate")).toHaveLength(1);
    const tasks = await asUser(USER_A, () => taskService.listTasks({}));
    expect(tasks).toHaveLength(1);
  });

  it("only one concurrent reject can claim a proposal", async () => {
    const proposed = await call(USER_A, "add_task", { title: "Reject race" });
    if (proposed.kind !== "proposed") throw new Error("expected proposal");
    const results = await Promise.allSettled([
      asUser(USER_A, () => actions.rejectAgentAction(proposed.action.id, { now: T0 })),
      asUser(USER_A, () => actions.rejectAgentAction(proposed.action.id, { now: T0 })),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const row = await asUser(USER_A, () => actions.getAgentActionRow(proposed.action.id));
    expect(row?.status).toBe("rejected");
  });

  it("treats an applying row older than 5 minutes as failed on apply", async () => {
    const proposed = await call(USER_A, "add_task", { title: "Stale applying task" });
    if (proposed.kind !== "proposed") throw new Error("expected proposal");
    context
      .openUserDb(USER_A)
      .sqlite.prepare("update agent_actions set status = 'applying', claim_started_at = ? where id = ?")
      .run(new Date(T0.getTime() - 6 * 60 * 1000).getTime(), proposed.action.id);
    await expect(
      asUser(USER_A, () => actions.applyAgentAction(proposed.action.id, { now: T0 })),
    ).rejects.toMatchObject({ status: 409, code: "failed" });
    const row = await asUser(USER_A, () => actions.getAgentActionRow(proposed.action.id));
    expect(row?.status).toBe("failed");
    expect(row?.resultJson).toMatchObject({ error: expect.stringMatching(/finish in time/) });
    expect(await asUser(USER_A, () => taskService.listTasks({}))).toHaveLength(0);
  });

  it("paginates owned actions newest first and filters by status", async () => {
    const one = await call(USER_A, "add_task", { title: "Page one" });
    const two = await call(USER_A, "add_task", { title: "Page two" });
    if (one.kind !== "proposed" || two.kind !== "proposed") throw new Error("expected proposals");
    await asUser(USER_A, () => actions.rejectAgentAction(one.action.id, { now: T0 }));
    const all = await asUser(USER_A, () => actions.listAgentActions({ limit: 1, offset: 0 }));
    expect(all.actions).toHaveLength(1);
    expect(all.total).toBe(2);
    expect(all.nextOffset).toBe(1);
    const rejected = await asUser(USER_A, () =>
      actions.listAgentActions({ status: "rejected", limit: 10 }),
    );
    expect(rejected.actions.map((action) => action.id)).toEqual([one.action.id]);
  });
});
