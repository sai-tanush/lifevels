import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "@playwright/test";
import { transactionRow, uniqueName, withE2eDb } from "./helpers";

function resetAgentState(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from agent_actions").run();
  });
  const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
  const systemPath = process.env.SYSTEM_DATABASE_PATH?.trim()
    ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
    : dbPath.replace(/\.db$/i, ".system.db");
  const system = new Database(systemPath);
  try {
    system.pragma("busy_timeout = 5000");
    system.prepare("delete from api_tokens").run();
    system.prepare("delete from auth_attempts where key like 'agent:%'").run();
  } finally {
    system.close();
  }
}

test("agent API tokens propose, apply in the browser, appear in the audit log and undo", async ({
  page,
  request,
}) => {
  resetAgentState();

  const tokenName = uniqueName("E2E agent");
  const taskTitle = uniqueName("Agent task");
  const accountName = uniqueName("Agent Account");
  const expenseNote = uniqueName("Agent lunch");
  const amount = 100 + Math.floor(Math.random() * 800);
  const amountText = `${amount}.25`;
  const expensePreviewTitle = `Add expense: ₹${amountText}`;

  // Create an account so the expense proposal has a real account to resolve.
  await page.goto("/finance/accounts");
  await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).first().click();
  const accountDialog = page.getByRole("dialog");
  await expect(accountDialog).toBeVisible();
  await accountDialog.getByLabel("Name").fill(accountName);
  await accountDialog.getByLabel("Type").selectOption({ label: "Savings" });
  await accountDialog.getByLabel("Opening balance (₹)").fill("1000");
  await accountDialog.getByRole("button", { name: "Add account" }).click();
  await expect(accountDialog).toBeHidden();
  await expect(page.getByRole("link", { name: new RegExp(accountName) })).toBeVisible();

  // Settings → Agent access: create a scoped token (auto-apply off by default).
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Agent access", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Create token" }).click();
  const createDialog = page.getByRole("dialog");
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel("Name").fill(tokenName);
  const boxes = createDialog.getByRole("checkbox");
  const count = await boxes.count();
  expect(count).toBe(10);
  for (let i = 0; i < count; i += 1) {
    await boxes.nth(i).check();
  }
  await expect(createDialog.getByRole("switch", { name: "Auto-apply write tools" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await createDialog.getByRole("button", { name: "Create token", exact: true }).click();
  const tokenCode = createDialog.getByTestId("agent-token-value");
  await expect(tokenCode).toBeVisible();
  const token = (await tokenCode.textContent())?.trim() ?? "";
  expect(token.startsWith("pvl_")).toBe(true);
  await expect(createDialog.getByRole("button", { name: "Copy token" })).toBeVisible();
  await createDialog.getByRole("button", { name: "I saved it" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const tokenRow = page.locator("li", { hasText: tokenName });
  await expect(tokenRow).toBeVisible();
  await expect(tokenRow).toContainText(token.slice(0, 8));

  const auth = { Authorization: `Bearer ${token}` };

  // Tools listing is filtered by scope and never cached.
  const toolsRes = await request.get("/api/v1/tools", { headers: auth });
  expect(toolsRes.status()).toBe(200);
  expect(toolsRes.headers()["cache-control"]).toBe("no-store");
  const toolsBody = (await toolsRes.json()) as { tools: Array<{ name: string }> };
  expect(toolsBody.tools.map((tool) => tool.name)).toEqual(
    expect.arrayContaining(["add_task", "add_expense", "list_tasks", "list_today"]),
  );

  // Propose a task with the token; nothing is written yet.
  const taskRes = await request.post("/api/v1/actions", {
    headers: auth,
    data: {
      tool: "add_task",
      input: { title: taskTitle, dueDate: "today" },
      requestText: "Add a task from the e2e test",
    },
  });
  expect(taskRes.status()).toBe(200);
  expect(taskRes.headers()["cache-control"]).toBe("no-store");
  const taskProposal = (await taskRes.json()) as {
    id: string;
    status: string;
    preview: { title: string };
  };
  expect(taskProposal.status).toBe("proposed");
  expect(taskProposal.preview.title).toContain(taskTitle);

  await page.goto("/tasks?view=today");
  await expect(page.getByText(taskTitle, { exact: true })).toHaveCount(0);

  // Apply in the browser from the action detail page, then see the task.
  await page.goto(`/settings/agent/actions/${taskProposal.id}`);
  await expect(page.getByRole("heading", { name: "Agent action", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("status")).toContainText("Applied.");
  await page.goto("/tasks?view=today");
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();

  // Propose an expense, apply it in the browser and see it in Finance.
  const expenseRes = await request.post("/api/v1/actions", {
    headers: auth,
    data: {
      tool: "add_expense",
      input: { amount: Number(amountText), account: accountName, category: "Food", note: expenseNote },
      requestText: "Log lunch",
    },
  });
  expect(expenseRes.status()).toBe(200);
  const expenseProposal = (await expenseRes.json()) as {
    id: string;
    status: string;
    preview: { title: string };
  };
  expect(expenseProposal.status).toBe("proposed");
  expect(expenseProposal.preview.title).toBe(expensePreviewTitle);

  await page.goto(`/settings/agent/actions/${expenseProposal.id}`);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("status")).toContainText("Applied.");
  await page.goto("/finance/transactions");
  await expect(transactionRow(page, expenseNote)).toBeVisible();

  // A read tool executes immediately and returns the created task.
  const readRes = await request.post("/api/v1/actions", {
    headers: auth,
    data: { tool: "list_tasks", input: { search: taskTitle } },
  });
  expect(readRes.status()).toBe(200);
  const readBody = (await readRes.json()) as {
    status: string;
    result: { tasks: Array<{ title: string }> };
  };
  expect(readBody.status).toBe("applied");
  expect(readBody.result.tasks.some((task) => task.title === taskTitle)).toBe(true);

  // Audit table shows both actions, their statuses and detail links.
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Recent agent actions" })).toBeVisible();
  const taskAuditRow = page.locator("tr", { hasText: taskTitle });
  await expect(taskAuditRow).toContainText("add_task");
  await expect(taskAuditRow).toContainText("Applied");
  const expenseAuditRow = page.locator("tr", { hasText: expensePreviewTitle });
  await expect(expenseAuditRow).toContainText("add_expense");
  await expect(expenseAuditRow).toContainText("Applied");
  await taskAuditRow.getByRole("link", { name: "Details" }).click();
  await expect(page).toHaveURL(/\/settings\/agent\/actions\/.+/);
  await expect(page.getByRole("heading", { name: "Agent action", level: 1 })).toBeVisible();
  await page.goto("/settings/agent");

  // Undo both applied actions from the audit table.
  const expenseRow = page.locator("tr", { hasText: expensePreviewTitle });
  await expenseRow.getByRole("button", { name: "Undo add_expense" }).click();
  await expect(expenseRow).toContainText("Undone");
  await page.goto("/finance/transactions");
  await expect(transactionRow(page, expenseNote)).toHaveCount(0);

  await page.goto("/settings/agent");
  const taskRow = page.locator("tr", { hasText: taskTitle });
  await taskRow.getByRole("button", { name: "Undo add_task" }).click();
  await expect(taskRow).toContainText("Undone");
  await page.goto("/tasks?view=today");
  await expect(page.getByText(taskTitle, { exact: true })).toHaveCount(0);

  // Revoke the token in Settings; the old token gets 401 on every endpoint.
  await page.goto("/settings/agent");
  const tokenItem = page.locator("li", { hasText: tokenName });
  await tokenItem.getByRole("button", { name: `Revoke ${tokenName}` }).click();
  const revokeDialog = page.getByRole("dialog");
  await expect(revokeDialog).toBeVisible();
  await revokeDialog.getByRole("button", { name: "Revoke token" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(tokenItem).toContainText("Revoked");

  const revokedActions = await request.post("/api/v1/actions", {
    headers: auth,
    data: { tool: "list_tasks", input: {} },
  });
  expect(revokedActions.status()).toBe(401);
  expect(((await revokedActions.json()) as { error: { code: string } }).error.code).toBe(
    "unauthorized",
  );
  const revokedTools = await request.get("/api/v1/tools", { headers: auth });
  expect(revokedTools.status()).toBe(401);

  // Mobile viewport: the settings page stays usable and does not overflow.
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Agent access", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create token" })).toBeVisible();
  await expect(page.getByText(tokenName, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Recent agent actions", level: 2 }),
  ).toBeVisible();
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(fits).toBe(true);
});
