import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Page } from "@playwright/test";
import { resetAgentState, waitForHydrated } from "./helpers";

let providerUrl = "";
let providerRequests = 0;

function completion(content: string): Record<string, unknown> {
  return {
    id: `cmpl_admin_${providerRequests}`,
    object: "chat.completion",
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content },
      },
    ],
    usage: { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 },
  };
}

const providerServer = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => chunks.push(chunk));
  req.on("end", () => {
    providerRequests += 1;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(completion("All set from the fake model.")));
  });
});

function systemDbPath(): string {
  if (process.env.SYSTEM_DATABASE_PATH?.trim()) {
    return path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim());
  }
  const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
  return dbPath.replace(/\.db$/i, ".system.db");
}

function resetAdminAgentState(): void {
  const file = systemDbPath();
  if (!fs.existsSync(file)) return;
  const sqlite = new Database(file);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const hasRuns = sqlite
      .prepare("select name from sqlite_master where type = 'table' and name = 'agent_runs'")
      .get();
    if (hasRuns) sqlite.prepare("delete from agent_runs").run();
    sqlite.prepare("delete from system_settings where key = 'agent_kill_switch'").run();
  } finally {
    sqlite.close();
  }
}

function killSwitchValue(): string | null {
  const file = systemDbPath();
  if (!fs.existsSync(file)) return null;
  const sqlite = new Database(file);
  try {
    const row = sqlite
      .prepare("select value from system_settings where key = 'agent_kill_switch'")
      .get() as { value: string } | undefined;
    return row?.value ?? null;
  } finally {
    sqlite.close();
  }
}

async function configureModelForm(
  page: Page,
  key = "sk-e2e-admin-agent-secret-1234",
): Promise<void> {
  await page.goto("/settings/agent", { waitUntil: "networkidle" });
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Agent access", level: 1 })).toBeVisible();
  // Wait for the hydrated form rather than interacting with server HTML.
  const provider = page.getByLabel("Provider");
  const model = page.getByLabel("Model", { exact: true });
  const saveButton = page.getByRole("button", { name: "Save model settings" });
  await expect(provider).toBeVisible();
  await expect(model).toBeEditable();
  await expect(provider).toBeEnabled();
  await expect(saveButton).toBeEnabled();
  await expect(async () => {
    await provider.selectOption("openai_compatible");
    await expect(page.getByLabel("Base URL")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(provider).toHaveValue("openai_compatible");
  await model.fill("fake-model");
  await page.getByLabel("Base URL").fill(`${providerUrl}/v1`);
  await page.getByLabel("API key").fill(key);
  await page.getByLabel("Daily call cap").fill("50");
  await saveButton.click();
  await expect(page.getByTestId("agent-key-status")).toContainText("•••• 1234");
  await expect(page.getByLabel("API key")).toHaveValue("");
}

test.beforeAll(async () => {
  await new Promise<void>((resolve) => {
    providerServer.listen(0, "127.0.0.1", () => resolve());
  });
  const address = providerServer.address();
  const port = typeof address === "object" && address ? address.port : 0;
  providerUrl = `http://127.0.0.1:${port}`;
});

test.afterEach(() => {
  resetAdminAgentState();
});

test.afterAll(async () => {
  providerServer.closeAllConnections?.();
  await new Promise<void>((resolve) => providerServer.close(() => resolve()));
});

test("logs a chat run, shows metadata only, and flips the global kill switch", async ({
  page,
  request,
}) => {
  resetAgentState({ systemTokens: true });
  resetAdminAgentState();
  const promptText = "hello from e2e admin test";
  const replyText = "All set from the fake model.";

  await configureModelForm(page);
  const requestsBefore = providerRequests;

  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await waitForHydrated(page);
  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await panel.getByTestId("agent-input").fill(promptText);
  await panel.getByRole("button", { name: "Send message" }).click();
  await expect(panel.getByText(replyText)).toBeVisible();
  expect(providerRequests).toBeGreaterThan(requestsBefore);
  await panel.getByRole("button", { name: "Close assistant" }).click();
  await expect(panel).toBeHidden();

  await page.goto("/admin/agent-logs");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Agent logs", level: 1 })).toBeVisible();
  await expect(page.getByTestId("agent-stat-runs")).toContainText("1");

  const runRow = page.getByTestId("agent-run-row").filter({ hasText: "fake-model" }).first();
  await expect(runRow).toBeVisible();
  await expect(runRow).toContainText("openai_compatible");
  await expect(runRow).toContainText("ok");

  await page
    .getByRole("button", { name: /^View run / })
    .first()
    .click();
  const detail = page.getByTestId("agent-run-detail");
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("openai_compatible");
  await expect(detail).toContainText("fake-model");
  await expect(detail).toContainText("ok");
  await expect(detail).not.toContainText(promptText);
  await expect(detail).not.toContainText(replyText);
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();
  await expect(page.locator("body")).not.toContainText(promptText);
  await expect(page.locator("body")).not.toContainText(replyText);

  const switchControl = page.getByRole("switch", { name: "Global kill switch" });
  await expect(switchControl).toHaveAttribute("aria-checked", "false");
  if (await switchControl.isDisabled()) {
    await page
      .getByTestId("agent-kill-switch-panel")
      .getByRole("button", { name: /Confirm it/ })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Password").fill("e2e");
    await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  await expect(switchControl).toBeEnabled();
  await switchControl.click();
  await expect(switchControl).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("agent-kill-switch-message")).toHaveText(
    "The assistant is turned off right now.",
  );
  expect(killSwitchValue()).toBe("true");

  const blockedApi = await request.get("/api/v1/tools");
  expect(blockedApi.status()).toBe(503);
  expect(await blockedApi.text()).toContain("The assistant is turned off right now.");

  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await waitForHydrated(page);
  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const blockedPanel = page.getByTestId("agent-panel");
  await expect(blockedPanel).toBeVisible();
  await expect(blockedPanel.getByText("The assistant is turned off right now.")).toBeVisible();

  await page.goto("/admin/agent-logs");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Agent logs", level: 1 })).toBeVisible();
  const switchAgain = page.getByRole("switch", { name: "Global kill switch" });
  await expect(switchAgain).toHaveAttribute("aria-checked", "true");
  await expect(switchAgain).toBeEnabled();
  await switchAgain.click();
  await expect(switchAgain).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("agent-kill-switch-message")).toHaveCount(0);
  expect(killSwitchValue()).toBe("false");

  const unblockedApi = await request.get("/api/v1/tools");
  expect(unblockedApi.status()).not.toBe(503);
});
