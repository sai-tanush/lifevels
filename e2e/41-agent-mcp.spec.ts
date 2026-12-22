import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { uniqueName, withE2eDb } from "./helpers";

function resetAgentState(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from agent_actions").run();
    sqlite.prepare("delete from agent_messages").run();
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

async function createTokenInSettings(page: Page, name: string): Promise<string> {
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Agent access", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Create token" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(name);
  const boxes = dialog.getByRole("checkbox");
  const count = await boxes.count();
  for (let i = 0; i < count; i += 1) await boxes.nth(i).check();
  await expect(dialog.getByRole("switch", { name: "Auto-apply write tools" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await dialog.getByRole("button", { name: "Create token", exact: true }).click();
  const tokenCode = dialog.getByTestId("agent-token-value");
  await expect(tokenCode).toBeVisible();
  const token = (await tokenCode.textContent())?.trim() ?? "";
  expect(token.startsWith("pvl_")).toBe(true);
  await dialog.getByRole("button", { name: "I saved it" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  return token;
}

const MCP_HEADERS = {
  Accept: "application/json, text/event-stream",
  "Content-Type": "application/json",
};

async function mcpPost(request: APIRequestContext, token: string, body: Record<string, unknown>) {
  const response = await request.post("/api/mcp", {
    headers: { ...MCP_HEADERS, Authorization: `Bearer ${token}` },
    data: body,
  });
  expect(response.status()).toBe(200);
  return { response, body: (await response.json()) as Record<string, unknown> };
}

test("MCP token proposes over JSON-RPC, shows in badge, panel and Settings, and confirms into a task", async ({
  page,
  request,
}) => {
  resetAgentState();
  const tokenName = uniqueName("E2E MCP");
  const firstTitle = uniqueName("MCP task");
  const rejectedTitle = uniqueName("MCP rejected");

  const token = await createTokenInSettings(page, tokenName);
  await expect(page.getByRole("heading", { name: "Connect an MCP client" })).toBeVisible();
  const endpoint = page.getByTestId("mcp-endpoint");
  await expect(endpoint).toContainText("/api/mcp");
  const claudeCode = page.getByTestId("mcp-snippet-claude-code");
  await expect(claudeCode).toContainText("claude mcp add --transport http planvell");
  await expect(claudeCode).toContainText("<token>");
  await expect(page.getByTestId("mcp-snippet-claude-desktop")).toContainText("mcp-remote");
  await expect(page.getByTestId("mcp-snippet-http")).toContainText("Authorization");
  await expect(page.locator("body")).not.toContainText(token);

  // Raw JSON-RPC against the stateless MCP endpoint.
  const init = await mcpPost(request, token, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "e2e-mcp", version: "1.0.0" },
    },
  });
  expect(init.response.headers()["cache-control"]).toBe("no-store");
  expect((init.body.result as { serverInfo: { name: string } }).serverInfo.name).toBe("planvell");

  const listed = await mcpPost(request, token, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
  });
  const names = (listed.body.result as { tools: Array<{ name: string }> }).tools.map(
    (tool) => tool.name,
  );
  expect(names).toEqual(
    expect.arrayContaining(["add_task", "list_tasks", "list_pending", "get_action"]),
  );

  const first = await mcpPost(request, token, {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "add_task", arguments: { title: firstTitle, dueDate: "today" } },
  });
  const firstResult = first.body.result as {
    content: Array<{ type: string; text?: string }>;
    structuredContent: { id: string; status: string };
  };
  expect(firstResult.content[0]?.text).toContain(`Proposed: Add task: ${firstTitle}.`);
  expect(firstResult.content[0]?.text).toContain("It is not saved yet.");
  expect(firstResult.content[0]?.text).toContain("Confirm it in Planvell");
  expect(firstResult.structuredContent.status).toBe("proposed");
  const firstId = firstResult.structuredContent.id;
  expect(firstId).toBeTruthy();

  // Nothing is written until confirmation.
  await page.goto("/tasks?view=today");
  await expect(page.getByText(firstTitle, { exact: true })).toHaveCount(0);

  // Badge and in-app panel show the waiting proposal; confirm it from the panel.
  await page.goto("/dashboard");
  await expect(page.getByTestId("agent-pending-badge")).toHaveText("1");
  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("panel-pending")).toBeVisible();
  const card = panel.getByTestId(`proposal-card-${firstId}`);
  await expect(card).toContainText(`Add task: ${firstTitle}`);
  await card.getByRole("button", { name: /^Confirm/ }).click();
  await expect(card).toContainText("Applied.");
  await panel.getByRole("button", { name: "Close assistant" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId("agent-pending-badge")).toHaveCount(0);

  await page.goto("/tasks?view=today");
  await expect(page.getByText(firstTitle, { exact: true })).toBeVisible();

  // A second proposal waits in Settings → Agent and can be rejected there.
  const second = await mcpPost(request, token, {
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "add_task", arguments: { title: rejectedTitle, dueDate: "today" } },
  });
  const secondId = (second.body.result as { structuredContent: { id: string } }).structuredContent
    .id;

  const pendingCall = await mcpPost(request, token, {
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "list_pending", arguments: {} },
  });
  const pendingResult = pendingCall.body.result as {
    structuredContent: { count: number; pending: Array<{ id: string }> };
  };
  expect(pendingResult.structuredContent.count).toBe(1);
  expect(pendingResult.structuredContent.pending[0]?.id).toBe(secondId);

  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Waiting for you", level: 2 })).toBeVisible();
  await expect(page.getByTestId("agent-pending-badge")).toHaveText("1");
  const secondCard = page.getByTestId(`proposal-card-${secondId}`);
  await expect(secondCard).toContainText(`Add task: ${rejectedTitle}`);
  await secondCard.getByRole("button", { name: /^Reject/ }).click();
  const auditRow = page.locator("tr", { hasText: rejectedTitle });
  await expect(auditRow).toContainText("Rejected");
  await expect(page.getByTestId("pending-empty")).toBeVisible();
  await expect(page.getByTestId("agent-pending-badge")).toHaveCount(0);

  await page.goto("/tasks?view=today");
  await expect(page.getByText(rejectedTitle, { exact: true })).toHaveCount(0);

  // Mobile viewport keeps the MCP settings section within the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Connect an MCP client" })).toBeVisible();
  await expect(page.getByTestId("mcp-endpoint")).toContainText("/api/mcp");
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(fits).toBe(true);
});
