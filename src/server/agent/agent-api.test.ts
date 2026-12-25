import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-agent-api-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "agent-api-test-session-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type TokenModule = typeof import("@/server/system/api-tokens");
type SessionModule = typeof import("@/lib/auth/session");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");
type AccountService = typeof import("@/server/services/accounts");
type FinanceService = typeof import("@/server/services/finance");
type TaskService = typeof import("@/server/services/tasks");
type ToolsRoute = typeof import("@/app/api/v1/tools/route");
type ActionsRoute = typeof import("@/app/api/v1/actions/route");
type ActionIdRoute = typeof import("@/app/api/v1/actions/[id]/route");
type ApplyRoute = typeof import("@/app/api/v1/actions/[id]/apply/route");
type RejectRoute = typeof import("@/app/api/v1/actions/[id]/reject/route");
type UndoRoute = typeof import("@/app/api/v1/actions/[id]/undo/route");
type ActionsModule = typeof import("@/server/agent/actions");

let context: ContextModule;
let tokenModule: TokenModule;
let sessionModule: SessionModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
let accountService: AccountService;
let financeService: FinanceService;
let taskService: TaskService;
let toolsRoute: ToolsRoute;
let actionsRoute: ActionsRoute;
let actionIdRoute: ActionIdRoute;
let applyRoute: ApplyRoute;
let rejectRoute: RejectRoute;
let undoRoute: UndoRoute;
let actionsModule: ActionsModule;

const USER_A = "api-user-a";
const USER_B = "api-user-b";
const SAME_ORIGIN = "http://localhost";
const ALL_SCOPES = [
  "tasks:read",
  "tasks:write",
  "habits:read",
  "habits:write",
  "money:read",
  "money:write",
  "journal:read",
  "journal:write",
  "gym:read",
  "gym:write",
];

function tokenFor(
  userId: string,
  options: { scopes?: string[]; autoApply?: boolean; name?: string; expiresInDays?: number | null } = {},
): string {
  return tokenModule.createApiToken({
    userId,
    name: options.name ?? "Test token",
    scopes: options.scopes ?? ALL_SCOPES,
    autoApply: options.autoApply ?? false,
    expiresInDays: options.expiresInDays ?? null,
  }).token;
}

async function sessionCookieFor(userId: string, email: string): Promise<string> {
  const token = await sessionModule.createSessionToken({ userId, email, sessionVersion: 0 });
  return `${sessionModule.SESSION_COOKIE}=${token}`;
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, "content-type": "application/json" };
}

function post(pathname: string, body: unknown, headers: Record<string, string>) {
  return new NextRequest(`http://localhost${pathname}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function postAction(token: string, tool: string, input: unknown, extra: Record<string, unknown> = {}) {
  const response = await actionsRoute.POST(
    post("/api/v1/actions", { tool, input, ...extra }, bearer(token)),
  );
  return { response, body: await response.json() };
}

async function getAction(token: string, id: string) {
  const response = await actionIdRoute.GET(
    new NextRequest(`http://localhost/api/v1/actions/${id}`, { headers: bearer(token) }),
    { params: Promise.resolve({ id }) },
  );
  return { response, body: await response.json() };
}

async function applyWithCookieHeaders(id: string, headers: Record<string, string>) {
  const response = await applyRoute.POST(
    new NextRequest(`http://localhost/api/v1/actions/${id}/apply`, {
      method: "POST",
      headers,
    }),
    { params: Promise.resolve({ id }) },
  );
  return { response, body: await response.json() };
}

async function applyWithCookie(id: string, cookie: string) {
  return applyWithCookieHeaders(id, { cookie, Origin: SAME_ORIGIN });
}

async function applyWithToken(id: string, token: string) {
  const response = await applyRoute.POST(
    new NextRequest(`http://localhost/api/v1/actions/${id}/apply`, {
      method: "POST",
      headers: bearer(token),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { response, body: await response.json() };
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
        email: "api-a@example.com",
        dbPath: path.join(process.env.USERS_DIR!, `${USER_A}.db`),
        role: "member",
        status: "active",
      },
      {
        id: USER_B,
        email: "api-b@example.com",
        dbPath: path.join(process.env.USERS_DIR!, `${USER_B}.db`),
        role: "member",
        status: "active",
      },
    ])
    .run();
  tokenModule = await import("@/server/system/api-tokens");
  sessionModule = await import("@/lib/auth/session");
  accountService = await import("@/server/services/accounts");
  financeService = await import("@/server/services/finance");
  taskService = await import("@/server/services/tasks");
  toolsRoute = await import("@/app/api/v1/tools/route");
  actionsRoute = await import("@/app/api/v1/actions/route");
  actionIdRoute = await import("@/app/api/v1/actions/[id]/route");
  applyRoute = await import("@/app/api/v1/actions/[id]/apply/route");
  rejectRoute = await import("@/app/api/v1/actions/[id]/reject/route");
  undoRoute = await import("@/app/api/v1/actions/[id]/undo/route");
  actionsModule = await import("@/server/agent/actions");

  await context.runWithUserDb(context.openUserDb(USER_A), () =>
    accountService.createAccount({
      name: "HDFC Savings",
      type: "savings",
      institution: "HDFC",
      openingBalancePaise: 100000,
      openingDate: "2026-01-01",
      color: "gray",
      note: null,
    }),
  );
});

beforeEach(() => {
  systemClient.systemDb.delete(systemSchema.apiTokens).run();
  systemClient.systemDb.delete(systemSchema.authAttempts).run();
  systemClient.systemDb.update(systemSchema.users).set({ sessionVersion: 0 }).run();
  for (const userId of [USER_A, USER_B]) {
    const sqlite = context.openUserDb(userId).sqlite;
    for (const table of ["agent_actions", "tasks", "transactions"]) {
      sqlite.prepare(`delete from ${table}`).run();
    }
  }
  delete process.env.AGENT_ENABLED;
  delete process.env.APP_URL;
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

describe("/api/v1 auth", () => {
  it("sends Cache-Control: no-store on success and error responses", async () => {
    const token = tokenFor(USER_A);
    const ok = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(token) }),
    );
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const bad = await toolsRoute.GET(new NextRequest("http://localhost/api/v1/tools"));
    expect(bad.status).toBe(401);
    expect(bad.headers.get("cache-control")).toBe("no-store");
    expect(await bad.json()).toEqual({
      error: { code: "unauthorized", message: expect.any(String) },
    });
  });

  it("returns the same 401 body for unknown, revoked and expired tokens", async () => {
    const unknown = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", {
        headers: bearer("pvl_this-is-not-a-real-token"),
      }),
    );
    const unknownBody = await unknown.json();

    const revokedToken = tokenFor(USER_A, { name: "Revoked" });
    const created = tokenModule.listApiTokens(USER_A).find((row) => row.name === "Revoked");
    tokenModule.revokeApiToken(USER_A, created!.id);
    const revoked = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(revokedToken) }),
    );
    expect(revoked.status).toBe(401);
    expect(await revoked.json()).toEqual(unknownBody);

    const expiredToken = tokenModule.createApiToken({
      userId: USER_A,
      name: "Expired",
      scopes: ["tasks:read"],
      expiresInDays: 30,
      now: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
    }).token;
    const expired = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(expiredToken) }),
    );
    expect(expired.status).toBe(401);
    expect(await expired.json()).toEqual(unknownBody);
    expect(unknown.status).toBe(401);
  });

  it("accepts a browser session cookie and rejects a bumped session version", async () => {
    const cookie = await sessionCookieFor(USER_A, "api-a@example.com");
    const ok = await actionsRoute.GET(
      new NextRequest("http://localhost/api/v1/actions", { headers: { cookie } }),
    );
    expect(ok.status).toBe(200);

    systemClient.systemDb
      .update(systemSchema.users)
      .set({ sessionVersion: 1 })
      .where((await import("drizzle-orm")).eq(systemSchema.users.id, USER_A))
      .run();
    const stale = await actionsRoute.GET(
      new NextRequest("http://localhost/api/v1/actions", { headers: { cookie } }),
    );
    expect(stale.status).toBe(401);
  });
});

describe("/api/v1 csrf defence", () => {
  it("requires a same-origin Origin or Sec-Fetch-Site for cookie mutations and exempts bearer tokens", async () => {
    const cookie = await sessionCookieFor(USER_A, "api-a@example.com");
    const token = tokenFor(USER_A, { scopes: ["tasks:read", "tasks:write"] });
    const proposed = await postAction(token, "add_task", { title: "CSRF target" });
    expect(proposed.body.status).toBe("proposed");
    const id = proposed.body.id;

    const noOrigin = await applyWithCookieHeaders(id, { cookie });
    expect(noOrigin.response.status).toBe(403);
    expect(noOrigin.body.error.code).toBe("forbidden");

    const badOrigin = await applyWithCookieHeaders(id, {
      cookie,
      Origin: "https://evil.example",
    });
    expect(badOrigin.response.status).toBe(403);
    expect((await getAction(token, id)).body.status).toBe("proposed");

    const wrongHost = await applyWithCookieHeaders(id, {
      cookie,
      Origin: "http://evil.example",
    });
    expect(wrongHost.response.status).toBe(403);

    const sameOrigin = await applyWithCookieHeaders(id, { cookie, Origin: SAME_ORIGIN });
    expect(sameOrigin.response.status).toBe(200);
    expect(sameOrigin.body.status).toBe("applied");

    const undoNoOrigin = await undoRoute.POST(
      new NextRequest(`http://localhost/api/v1/actions/${id}/undo`, {
        method: "POST",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(undoNoOrigin.status).toBe(403);
    const undoWrongOrigin = await undoRoute.POST(
      new NextRequest(`http://localhost/api/v1/actions/${id}/undo`, {
        method: "POST",
        headers: { cookie, Origin: "https://evil.example" },
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(undoWrongOrigin.status).toBe(403);
    const undoFetchSite = await undoRoute.POST(
      new NextRequest(`http://localhost/api/v1/actions/${id}/undo`, {
        method: "POST",
        headers: { cookie, "Sec-Fetch-Site": "same-origin" },
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(undoFetchSite.status).toBe(200);

    const actionsNoOrigin = await actionsRoute.POST(
      post(
        "/api/v1/actions",
        { tool: "list_tasks", input: {} },
        { cookie, "content-type": "application/json" },
      ),
    );
    expect(actionsNoOrigin.status).toBe(403);
    const actionsSameOrigin = await actionsRoute.POST(
      post(
        "/api/v1/actions",
        { tool: "add_task", input: { title: "Browser CSRF ok" } },
        { cookie, Origin: SAME_ORIGIN, "content-type": "application/json" },
      ),
    );
    expect(actionsSameOrigin.status).toBe(200);

    process.env.APP_URL = "https://lifevels.example.com";
    try {
      const second = await postAction(token, "add_task", { title: "CSRF target 2" });
      const viaAppUrl = await applyWithCookieHeaders(second.body.id, {
        cookie,
        Origin: "https://lifevels.example.com",
      });
      expect(viaAppUrl.response.status).toBe(200);
    } finally {
      delete process.env.APP_URL;
    }

    const bearerRes = await actionsRoute.POST(
      new NextRequest("http://localhost/api/v1/actions", {
        method: "POST",
        headers: { ...bearer(token), Origin: "https://evil.example" },
        body: JSON.stringify({ tool: "add_task", input: { title: "Bearer exempt" } }),
      }),
    );
    expect(bearerRes.status).toBe(200);
    expect((await bearerRes.json()).status).toBe("proposed");
  });
});

describe("/api/v1 tools and scopes", () => {
  it("lists only tools the token's scopes allow, with JSON schema, risk and scope", async () => {
    const scoped = tokenFor(USER_A, { scopes: ["tasks:read"] });
    const response = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(scoped) }),
    );
    const body = await response.json();
    const names = body.tools.map((tool: { name: string }) => tool.name);
    expect(names).toContain("list_tasks");
    expect(names).not.toContain("add_task");
    expect(names).toContain("list_today");
    expect(names).not.toContain("list_accounts");

    const full = tokenFor(USER_A);
    const fullResponse = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(full) }),
    );
    const fullBody = await fullResponse.json();
    expect(fullBody.tools).toHaveLength(16);
    const fullNames = fullBody.tools.map((tool: { name: string }) => tool.name);
    expect(fullNames).not.toContain("ask_user");
    expect(fullNames).not.toContain("update_proposal");
    const addTask = fullBody.tools.find((tool: { name: string }) => tool.name === "add_task");
    expect(addTask).toMatchObject({
      name: "add_task",
      risk: "write",
      scope: "tasks:write",
      scopes: ["tasks:write"],
    });
    expect(addTask.inputSchema.type).toBe("object");
    expect(addTask.inputSchema.properties.title).toBeDefined();
  });

  it("never exposes the chat-only tools as actions over /api/v1", async () => {
    const full = tokenFor(USER_A);
    for (const [tool, input] of [
      ["ask_user", { question: "Which account?" }],
      ["update_proposal", { id: "x", changes: { amount: 1 } }],
    ] as const) {
      const { response, body } = await postAction(full, tool, input);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(body.error.message).toMatch(/only available in chat/i);
    }
  });

  it("lists no write or money tools for a read-only token", async () => {
    const readOnly = tokenFor(USER_A, {
      scopes: ALL_SCOPES.filter((scope) => scope.endsWith(":read")),
    });
    const response = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(readOnly) }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.tools.length).toBeGreaterThan(0);
    for (const tool of body.tools) {
      expect(tool.risk).toBe("read");
    }
    const names = body.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "list_today",
        "list_tasks",
        "list_habits",
        "list_accounts",
        "list_categories",
        "get_month_summary",
        "list_workouts_recent",
      ]),
    );
    expect(names).not.toContain("add_task");
    expect(names).not.toContain("add_expense");
  });

  it("lets a single read scope use list_today and reports omitted sections", async () => {
    const tasksOnly = tokenFor(USER_A, { scopes: ["tasks:read"] });
    const response = await postAction(tasksOnly, "list_today", {});
    expect(response.response.status).toBe(200);
    expect(response.body.result.omitted).toEqual(["habits", "journal", "money"]);
    expect(response.body.result).not.toHaveProperty("spend");
  });

  it("enforces scopes with 403 for every tool missing a required scope", async () => {
    const response = await postAction(
      tokenFor(USER_A, { scopes: ["tasks:read"] }),
      "add_task",
      { title: "Nope" },
    );
    expect(response.response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: "forbidden", message: expect.stringContaining("tasks:write") },
    });

    const moneyResponse = await postAction(
      tokenFor(USER_A, { scopes: ["money:read"] }),
      "add_expense",
      { amount: 10, account: "HDFC Savings", category: "Food" },
    );
    expect(moneyResponse.response.status).toBe(403);
  });

  it("validates body and tool input with consistent errors", async () => {
    const token = tokenFor(USER_A);
    const badJson = await actionsRoute.POST(
      new NextRequest("http://localhost/api/v1/actions", {
        method: "POST",
        headers: bearer(token),
        body: "{not json",
      }),
    );
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).error.code).toBe("invalid_json");

    const badInput = await postAction(token, "add_task", { title: "" });
    expect(badInput.response.status).toBe(400);
    expect(badInput.body.error.code).toBe("invalid_input");

    const unknown = await postAction(token, "delete_everything", {});
    expect(unknown.response.status).toBe(404);
  });
});

describe("/api/v1 actions flow", () => {
  it("proposes, applies in the browser, shows the result and undoes", async () => {
    const token = tokenFor(USER_A);
    const cookie = await sessionCookieFor(USER_A, "api-a@example.com");
    const proposed = await postAction(token, "add_task", {
      title: "API created task",
      dueDate: "today",
    });
    expect(proposed.response.status).toBe(200);
    expect(proposed.body).toMatchObject({
      status: "proposed",
      preview: { title: "Add task: API created task", risk: "write" },
    });
    expect(
      await context.runWithUserDb(context.openUserDb(USER_A), () => taskService.listTasks({})),
    ).toHaveLength(0);

    // A token without auto-apply cannot apply.
    const refused = await applyWithToken(proposed.body.id, token);
    expect(refused.response.status).toBe(403);
    expect(refused.body.error.code).toBe("forbidden");

    const listed = await actionsRoute.GET(
      new NextRequest("http://localhost/api/v1/actions?status=proposed", {
        headers: bearer(token),
      }),
    );
    const listBody = await listed.json();
    expect(listBody.actions.map((action: { id: string }) => action.id)).toEqual([proposed.body.id]);

    const detail = await getAction(token, proposed.body.id);
    expect(detail.response.status).toBe(200);
    expect(detail.body.input).toMatchObject({ title: "API created task" });

    const applied = await applyWithCookie(proposed.body.id, cookie);
    expect(applied.response.status).toBe(200);
    expect(applied.body.status).toBe("applied");
    expect(applied.body.undoable).toBe(true);
    const tasks = await context.runWithUserDb(context.openUserDb(USER_A), () =>
      taskService.listTasks({}),
    );
    expect(tasks.map((task) => task.title)).toEqual(["API created task"]);

    const tasksResponse = await postAction(token, "list_tasks", {});
    expect(tasksResponse.body.result.tasks.map((task: { title: string }) => task.title)).toEqual([
      "API created task",
    ]);
    const storedRead = await getAction(token, tasksResponse.body.id);
    expect(storedRead.body.result).toEqual({ tool: "list_tasks", count: 1 });
    expect(JSON.stringify(storedRead.body.result)).not.toContain("API created task");

    const undoRefused = await undoRoute.POST(
      new NextRequest(`http://localhost/api/v1/actions/${proposed.body.id}/undo`, {
        method: "POST",
        headers: bearer(token),
      }),
      { params: Promise.resolve({ id: proposed.body.id }) },
    );
    expect(undoRefused.status).toBe(403);

    const undone = await undoRoute.POST(
      new NextRequest(`http://localhost/api/v1/actions/${proposed.body.id}/undo`, {
        method: "POST",
        headers: { cookie, Origin: SAME_ORIGIN },
      }),
      { params: Promise.resolve({ id: proposed.body.id }) },
    );
    expect(undone.status).toBe(200);
    expect((await undone.json()).status).toBe("undone");
    expect(
      await context.runWithUserDb(context.openUserDb(USER_A), () => taskService.listTasks({})),
    ).toHaveLength(0);
  });

  it("rejects proposals only from a browser session", async () => {
    const token = tokenFor(USER_A, { scopes: ["tasks:write"] });
    const cookie = await sessionCookieFor(USER_A, "api-a@example.com");
    const proposed = await postAction(token, "add_task", { title: "Reject me" });
    const tokenReject = await rejectRoute.POST(
      new NextRequest(`http://localhost/api/v1/actions/${proposed.body.id}/reject`, {
        method: "POST",
        headers: bearer(token),
      }),
      { params: Promise.resolve({ id: proposed.body.id }) },
    );
    expect(tokenReject.status).toBe(403);
    const rejected = await rejectRoute.POST(
      new NextRequest(`http://localhost/api/v1/actions/${proposed.body.id}/reject`, {
        method: "POST",
        headers: { cookie, Origin: SAME_ORIGIN },
      }),
      { params: Promise.resolve({ id: proposed.body.id }) },
    );
    expect(rejected.status).toBe(200);
    expect((await rejected.json()).status).toBe("rejected");
    const applyRejected = await applyWithCookie(proposed.body.id, cookie);
    expect(applyRejected.response.status).toBe(409);
  });

  it("auto-applies write tools for an auto-apply token but never money tools", async () => {
    const token = tokenFor(USER_A, {
      scopes: ["tasks:read", "tasks:write", "money:read", "money:write"],
      autoApply: true,
    });
    const cookie = await sessionCookieFor(USER_A, "api-a@example.com");

    const write = await postAction(token, "add_task", { title: "Auto applied task" });
    expect(write.response.status).toBe(200);
    expect(write.body.status).toBe("applied");
    expect(write.body.result).toMatchObject({ title: "Auto applied task" });
    expect(
      await context.runWithUserDb(context.openUserDb(USER_A), () => taskService.listTasks({})),
    ).toHaveLength(1);

    // Money is proposed even with auto_apply on.
    const expense = await postAction(token, "add_expense", {
      amount: 99.5,
      account: "HDFC Savings",
      category: "Food",
    });
    expect(expense.body.status).toBe("proposed");
    expect(
      await context.runWithUserDb(context.openUserDb(USER_A), () =>
        financeService.listTransactions({}),
      ),
    ).toHaveLength(0);

    // A token can never apply a money proposal, even with auto_apply.
    const tokenApplyMoney = await applyWithToken(expense.body.id, token);
    expect(tokenApplyMoney.response.status).toBe(403);
    const cookieApplyMoney = await applyWithCookie(expense.body.id, cookie);
    expect(cookieApplyMoney.response.status).toBe(200);
    expect(cookieApplyMoney.body.result).toMatchObject({ type: "expense", amountPaise: 9950 });

    // A token can never apply a proposal made by the browser/chat (no token owner).
    const browserProposal = await actionsRoute.POST(
      post(
        "/api/v1/actions",
        { tool: "add_task", input: { title: "Browser proposed then token applied" } },
        { cookie, Origin: SAME_ORIGIN, "content-type": "application/json" },
      ),
    );
    const proposalBody = await browserProposal.json();
    expect(proposalBody.status).toBe("proposed");
    const tokenApplyBrowser = await applyWithToken(proposalBody.id, token);
    expect(tokenApplyBrowser.response.status).toBe(403);
    expect(tokenApplyBrowser.body.error.code).toBe("forbidden");
    const cookieApplyBrowser = await applyWithCookie(proposalBody.id, cookie);
    expect(cookieApplyBrowser.response.status).toBe(200);
  });

  it("tokens can only apply proposals they created themselves", async () => {
    const tokenARecord = tokenModule.createApiToken({
      userId: USER_A,
      name: "Token A",
      scopes: ["tasks:read", "tasks:write"],
      autoApply: false,
    });
    const tokenBRecord = tokenModule.createApiToken({
      userId: USER_A,
      name: "Token B",
      scopes: ["tasks:read", "tasks:write"],
      autoApply: true,
    });
    const fromA = await postAction(tokenARecord.token, "add_task", { title: "Token A proposal" });
    expect(fromA.body.status).toBe("proposed");
    const bAppliesA = await applyWithToken(fromA.body.id, tokenBRecord.token);
    expect(bAppliesA.response.status).toBe(403);
    expect(bAppliesA.body.error.code).toBe("forbidden");

    const chatProposal = await context.runWithUserDb(context.openUserDb(USER_A), () =>
      actionsModule.executeToolRequest({
        toolName: "add_task",
        rawInput: { title: "Chat proposal" },
        scopes: ["tasks:read", "tasks:write"],
        source: "chat",
        tokenId: null,
        now: new Date(),
      }),
    );
    if (chatProposal.kind !== "proposed") throw new Error("expected chat proposal");
    const bAppliesChat = await applyWithToken(chatProposal.action.id, tokenBRecord.token);
    expect(bAppliesChat.response.status).toBe(403);
    expect(bAppliesChat.body.error.code).toBe("forbidden");

    // Positive: a token with auto-apply can apply its own pending write proposal.
    const ownProposal = await context.runWithUserDb(context.openUserDb(USER_A), () =>
      actionsModule.executeToolRequest({
        toolName: "add_task",
        rawInput: { title: "Owned proposal" },
        scopes: ["tasks:read", "tasks:write"],
        source: "api",
        tokenId: tokenBRecord.row.id,
        autoApply: false,
        now: new Date(),
      }),
    );
    if (ownProposal.kind !== "proposed") throw new Error("expected own proposal");
    const ownApplied = await applyWithToken(ownProposal.action.id, tokenBRecord.token);
    expect(ownApplied.response.status).toBe(200);
    expect(ownApplied.body.status).toBe("applied");
  });

  it("returns 409 with duplicateOf for a duplicate proposal inside 10 minutes unless forced", async () => {
    const token = tokenFor(USER_A, { scopes: ["tasks:write"] });
    const first = await postAction(token, "add_task", { title: "Same task" });
    expect(first.body.status).toBe("proposed");
    const duplicate = await postAction(token, "add_task", { title: "Same task" });
    expect(duplicate.response.status).toBe(409);
    expect(duplicate.body).toMatchObject({
      duplicateOf: first.body.id,
      error: { code: "duplicate" },
    });
    const forced = await postAction(token, "add_task", { title: "Same task" }, { force: true });
    expect(forced.response.status).toBe(200);
    expect(forced.body.status).toBe("proposed");
    expect(forced.body.id).not.toBe(first.body.id);
  });

  it("isolates tokens across users over HTTP", async () => {
    const tokenA = tokenFor(USER_A, { scopes: ["tasks:read", "tasks:write"] });
    const tokenB = tokenFor(USER_B, { scopes: ["tasks:read", "tasks:write"] });
    const createdA = await postAction(tokenA, "add_task", { title: "Secret A task" });
    expect(createdA.body.status).toBe("proposed");
    const listB = await actionsRoute.GET(
      new NextRequest("http://localhost/api/v1/actions", { headers: bearer(tokenB) }),
    );
    expect((await listB.json()).actions).toEqual([]);
    const detailB = await getAction(tokenB, createdA.body.id);
    expect(detailB.response.status).toBe(404);
    const applyB = await applyWithToken(createdA.body.id, tokenB);
    expect(applyB.response.status).toBe(404);
    const completeB = await postAction(tokenB, "complete_task", { task: "Secret A task" });
    expect(completeB.response.status).toBe(422);
  });

  it("paginates actions with limit and offset", async () => {
    const token = tokenFor(USER_A, { scopes: ["tasks:write"] });
    await postAction(token, "add_task", { title: "One" });
    await postAction(token, "add_task", { title: "Two" });
    const page = await actionsRoute.GET(
      new NextRequest("http://localhost/api/v1/actions?limit=1&offset=0", {
        headers: bearer(token),
      }),
    );
    const body = await page.json();
    expect(body.actions).toHaveLength(1);
    expect(body.total).toBe(2);
    expect(body.nextOffset).toBe(1);
  });
});

describe("/api/v1 safety", () => {
  it("returns 404 everywhere when AGENT_ENABLED=false", async () => {
    const token = tokenFor(USER_A);
    process.env.AGENT_ENABLED = "false";
    const tools = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(token) }),
    );
    expect(tools.status).toBe(404);
    expect(tools.headers.get("cache-control")).toBe("no-store");
    const actionsResponse = await actionsRoute.POST(
      post("/api/v1/actions", { tool: "list_tasks", input: {} }, bearer(token)),
    );
    expect(actionsResponse.status).toBe(404);
    delete process.env.AGENT_ENABLED;
  delete process.env.APP_URL;
  });

  it("rate limits 60 requests per minute per token", async () => {
    const token = tokenFor(USER_A, { scopes: ["tasks:read"] });
    for (let i = 0; i < 60; i += 1) {
      const response = await toolsRoute.GET(
        new NextRequest("http://localhost/api/v1/tools", { headers: bearer(token) }),
      );
      expect(response.status).toBe(200);
    }
    const limited = await toolsRoute.GET(
      new NextRequest("http://localhost/api/v1/tools", { headers: bearer(token) }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect((await limited.json()).error.code).toBe("rate_limited");
  });

  it("rate limits 20 proposals per minute per token", async () => {
    const token = tokenFor(USER_A, { scopes: ["tasks:write"] });
    for (let i = 0; i < 20; i += 1) {
      const response = await postAction(token, "add_task", { title: `Proposal ${i}` });
      expect(response.response.status).toBe(200);
    }
    const limited = await postAction(token, "add_task", { title: "Proposal 21" });
    expect(limited.response.status).toBe(429);
    expect(limited.body.error.code).toBe("rate_limited");
  });
});
