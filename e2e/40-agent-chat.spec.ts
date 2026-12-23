import http from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { resetAgentState, transactionRow, uniqueName, withE2eDb } from "./helpers";

type Scenario = "two" | "ambiguous" | "text";

let providerUrl = "";
let scenario: Scenario = "text";
let activeAccount = "";
let activeCategory = "Food";
let ambiguityQuery = "";
let exactAccount = "";
let providerRequests = 0;

function completion(
  content: string | null,
  toolCalls?: Array<{ name: string; args: Record<string, unknown> }>,
): Record<string, unknown> {
  const message: Record<string, unknown> = { role: "assistant", content };
  if (toolCalls && toolCalls.length > 0) {
    message.tool_calls = toolCalls.map((call, index) => ({
      id: `call_${providerRequests}_${index}`,
      type: "function",
      function: { name: call.name, arguments: JSON.stringify(call.args) },
    }));
  }
  return {
    id: `cmpl_${providerRequests}`,
    object: "chat.completion",
    choices: [
      {
        index: 0,
        finish_reason: toolCalls && toolCalls.length > 0 ? "tool_calls" : "stop",
        message,
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}

function fakeResponse(body: {
  messages?: Array<{ role: string; content?: string | null }>;
  tools?: unknown[];
}): Record<string, unknown> {
  const messages = body.messages ?? [];
  if (!body.tools || body.tools.length === 0) {
    return completion("OK");
  }
  const last = messages[messages.length - 1];
  if (!last) return completion("OK", undefined);
  if (last.role === "tool") {
    const toolText = typeof last.content === "string" ? last.content : "";
    if (scenario === "ambiguous") {
      if (toolText.includes("candidates")) {
        return completion(`Which account did you mean: ${exactAccount} or the other matching one?`);
      }
      return completion("I drafted the expense. Confirm it to record it.");
    }
    return completion("I drafted both. Confirm them to add them.");
  }
  if (scenario === "text" || last.role !== "user") {
    return completion("All set.");
  }
  if (scenario === "ambiguous") {
    const assistantText = messages
      .filter((message) => message.role === "assistant")
      .map((message) => message.content ?? "")
      .join("\n");
    const asked = /Which account did you mean/.test(assistantText);
    return completion(null, [
      {
        name: "add_expense",
        args: {
          amount: 300,
          account: asked ? exactAccount : ambiguityQuery,
          category: activeCategory,
          date: "today",
          note: "Snacks",
        },
      },
    ]);
  }
  return completion(null, [
    { name: "add_task", args: { title: "Buy milk", dueDate: "tomorrow", priority: "medium" } },
    {
      name: "add_expense",
      args: {
        amount: 450,
        account: activeAccount,
        category: activeCategory,
        date: "today",
        note: "Lunch",
      },
    },
  ]);
}

const providerServer = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => chunks.push(chunk));
  req.on("end", () => {
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
    } catch {
      body = {};
    }
    providerRequests += 1;
    const payload = fakeResponse(body as Parameters<typeof fakeResponse>[0]);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(payload));
  });
});

test.beforeAll(async () => {
  await new Promise<void>((resolve) => {
    providerServer.listen(0, "127.0.0.1", () => resolve());
  });
  const address = providerServer.address();
  const port = typeof address === "object" && address ? address.port : 0;
  providerUrl = `http://127.0.0.1:${port}`;
});

test.afterAll(async () => {
  providerServer.closeAllConnections?.();
  await new Promise<void>((resolve) => providerServer.close(() => resolve()));
});

function expenseCategoryFromDb(): string {
  return withE2eDb((sqlite) => {
    const preferred = sqlite
      .prepare("select name from fin_categories where type = 'expense' and name = 'Food' limit 1")
      .get() as { name: string } | undefined;
    if (preferred) return preferred.name;
    const row = sqlite
      .prepare("select name from fin_categories where type = 'expense' order by sort_order limit 1")
      .get() as { name: string } | undefined;
    return row?.name ?? "Food";
  });
}

async function createAccount(page: Page, name: string): Promise<void> {
  await page.goto("/finance/accounts");
  await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Type").selectOption({ label: "Savings" });
  await dialog.getByLabel("Opening balance (₹)").fill("1000");
  await dialog.getByRole("button", { name: "Add account" }).click();
  await expect(dialog).toBeHidden();
}

async function configureModelForm(page: Page, key = "sk-e2e-secret-key-1234"): Promise<void> {
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Agent access", level: 1 })).toBeVisible();
  const provider = page.getByLabel("Provider");
  await expect(async () => {
    await provider.selectOption("openai_compatible");
    await expect(page.getByLabel("Base URL")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(provider).toHaveValue("openai_compatible");
  const baseUrl = page.getByLabel("Base URL");
  await expect(baseUrl).toBeVisible();
  await page.getByLabel("Model", { exact: true }).fill("fake-model");
  await baseUrl.fill(`${providerUrl}/v1`);
  await page.getByLabel("API key").fill(key);
  await page.getByLabel("Daily call cap").fill("50");
  await page.getByRole("button", { name: "Save model settings" }).click();
  await expect(page.getByTestId("agent-key-status")).toContainText("•••• 1234");
  await expect(page.getByLabel("API key")).toHaveValue("");
}

test("configures a model, proposes a task and expense, confirms and undoes one", async ({
  page,
}) => {
  resetAgentState();
  scenario = "two";
  activeCategory = expenseCategoryFromDb();
  activeAccount = uniqueName("Agent Account");
  await createAccount(page, activeAccount);

  await configureModelForm(page);
  await expect(page.getByTestId("agent-key-status")).toContainText("•••• 1234");
  await expect(page.locator("body")).not.toContainText("sk-e2e-secret-key-1234");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByTestId("agent-test-result")).toHaveText("Connected");

  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("agent-input")).toBeVisible();

  await panel
    .getByTestId("agent-input")
    .fill(`add task buy milk tomorrow and spent 450 on lunch from ${activeAccount}`);
  await panel.getByRole("button", { name: "Send message" }).click();
  await expect(panel.getByText("I drafted both. Confirm them to add them.")).toBeVisible();
  const cards = panel.locator('[data-testid^="proposal-card-"]');
  await expect(cards).toHaveCount(2);

  const taskCard = cards.filter({ hasText: "Add task: Buy milk" });
  await expect(taskCard.locator("dt", { hasText: "Due" })).toBeVisible();
  await expect(taskCard.locator("dd").filter({ hasText: /\d/ })).toBeVisible();
  await taskCard.getByRole("button", { name: /^Confirm/ }).click();
  await expect(taskCard).toContainText("Applied.");

  const expenseCard = cards.filter({ hasText: "Add expense: ₹450.00" });
  await expect(expenseCard).toContainText("Money");
  await expenseCard.getByRole("button", { name: /^Confirm/ }).click();
  await expect(expenseCard).toContainText("Applied.");

  await panel.getByRole("button", { name: "Close assistant" }).click();
  await expect(panel).toBeHidden();

  await page.goto("/tasks?view=upcoming");
  await expect(page.getByText("Buy milk", { exact: true })).toBeVisible();
  await page.goto("/finance/transactions");
  await expect(transactionRow(page, "Lunch")).toBeVisible();

  // Proposals survive a reload and are loaded from agent_actions.
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  const commandDialog = page.getByRole("dialog", { name: "Command menu" });
  await expect(commandDialog).toBeVisible();
  await commandDialog.getByPlaceholder("Search pages or run a command…").fill("Ask Planvell");
  await commandDialog
    .getByRole("option", { name: /Ask Planvell/ })
    .first()
    .click();
  const reopened = page.getByTestId("agent-panel");
  await expect(reopened).toBeVisible();
  const appliedTaskCard = reopened
    .locator('[data-testid^="proposal-card-"]')
    .filter({ hasText: "Add task: Buy milk" });
  await expect(appliedTaskCard).toContainText("Applied.");
  await appliedTaskCard.getByRole("button", { name: /^Undo/ }).click();
  await expect(appliedTaskCard).toContainText("Undone");
  await reopened.getByRole("button", { name: "Close assistant" }).click();

  await page.goto("/tasks?view=upcoming");
  await expect(page.getByText("Buy milk", { exact: true })).toHaveCount(0);
  await page.goto("/finance/transactions");
  await expect(transactionRow(page, "Lunch")).toBeVisible();
});

test("asks one question when an account is ambiguous, then proposes after the answer", async ({
  page,
}) => {
  resetAgentState();
  scenario = "ambiguous";
  activeCategory = expenseCategoryFromDb();
  const stem = uniqueName("Agent Bank");
  exactAccount = `${stem} One`;
  ambiguityQuery = stem;
  await createAccount(page, exactAccount);
  await createAccount(page, `${stem} Two`);
  await configureModelForm(page);

  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  const commandDialog = page.getByRole("dialog", { name: "Command menu" });
  await expect(commandDialog).toBeVisible();
  await commandDialog.getByPlaceholder("Search pages or run a command…").fill("Ask Planvell");
  await commandDialog
    .getByRole("option", { name: /Ask Planvell/ })
    .first()
    .click();

  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  const cards = panel.locator('[data-testid^="proposal-card-"]');

  await panel.getByTestId("agent-input").fill("spent 300 on snacks");
  await panel.getByRole("button", { name: "Send message" }).click();
  await expect(panel.getByText(/Which account did you mean/)).toBeVisible();
  await expect(cards).toHaveCount(0);

  await panel.getByTestId("agent-input").fill(exactAccount);
  await panel.getByRole("button", { name: "Send message" }).click();
  await expect(panel.getByText("I drafted the expense. Confirm it to record it.")).toBeVisible();
  await expect(cards).toHaveCount(1);
  const card = cards.first();
  await expect(card).toContainText("Add expense: ₹300.00");
  await card.getByRole("button", { name: /^Confirm/ }).click();
  await expect(card).toContainText("Applied.");

  await panel.getByRole("button", { name: "Close assistant" }).click();
  await page.goto("/finance/transactions");
  await expect(transactionRow(page, "Snacks")).toBeVisible();
});

test("mobile panel opens from quick add at 390 and hides voice when unsupported", async ({
  page,
}) => {
  resetAgentState();
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert into settings (key, value) values ('voice.engine', 'browser') on conflict(key) do update set value = excluded.value",
      )
      .run();
  });
  scenario = "text";
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      value: undefined,
      configurable: true,
    });
  });
  await configureModelForm(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");

  await page.getByRole("button", { name: "Quick add" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: /Ask Planvell/ }).click();

  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(380);
  expect(box!.height).toBeGreaterThanOrEqual(700);
  await expect(panel.getByTestId("agent-mic-button")).toHaveCount(0);

  const input = panel.getByTestId("agent-input");
  await input.fill("What's left today?");
  await input.press("Shift+Enter");
  await expect(input).toHaveValue("What's left today?\n");
  await expect(panel.getByText("All set.")).toHaveCount(0);
  await input.press("Enter");
  await expect(panel.getByText("All set.")).toBeVisible();
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(fits).toBe(true);
});

test("voice button appears with a speech stub, streams text and never auto-sends", async ({
  page,
}) => {
  resetAgentState();
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert into settings (key, value) values ('voice.engine', 'browser') on conflict(key) do update set value = excluded.value",
      )
      .run();
  });
  scenario = "text";
  const requestsBefore = providerRequests;
  await page.addInitScript(() => {
    const scope = window as unknown as {
      __fakeSpeech: {
        instances: Array<{
          onresult: ((event: unknown) => void) | null;
          onerror: ((event: { error: string }) => void) | null;
          onend: (() => void) | null;
        }>;
      };
      SpeechRecognition: unknown;
      webkitSpeechRecognition: unknown;
    };
    scope.__fakeSpeech = { instances: [] };
    class FakeSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      maxAlternatives = 1;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        // started
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    const originalStart = FakeSpeechRecognition.prototype.start;
    FakeSpeechRecognition.prototype.start = function start(this: FakeSpeechRecognition) {
      scope.__fakeSpeech.instances.push(this);
      originalStart.call(this);
    };
    Object.defineProperty(window, "SpeechRecognition", {
      value: FakeSpeechRecognition,
      configurable: true,
    });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      value: FakeSpeechRecognition,
      configurable: true,
    });
  });
  await configureModelForm(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  const mic = panel.getByTestId("agent-mic-button");
  await expect(mic).toBeVisible();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await mic.click();
  await expect(panel.getByText("Listening…")).toBeVisible();
  await expect(mic).toHaveAttribute("aria-pressed", "true");
  await expect(mic.locator("svg.lucide-square")).toBeVisible();

  await panel.evaluate(() => {
    const scope = window as unknown as {
      __fakeSpeech: {
        instances: Array<{
          onresult: ((event: unknown) => void) | null;
          onerror: ((event: { error: string }) => void) | null;
          onend: (() => void) | null;
        }>;
      };
    };
    const instance = scope.__fakeSpeech.instances[scope.__fakeSpeech.instances.length - 1];
    const result = Object.assign([{ transcript: "buy milk" }], { isFinal: false });
    instance.onresult?.({ resultIndex: 0, results: [result] });
  });
  await expect(panel.getByTestId("agent-input")).toHaveValue("buy milk");
  expect(providerRequests).toBe(requestsBefore);
  await expect(panel.getByText("All set.")).toHaveCount(0);

  await panel.evaluate(() => {
    const scope = window as unknown as {
      __fakeSpeech: {
        instances: Array<{
          onresult: ((event: unknown) => void) | null;
          onerror: ((event: { error: string }) => void) | null;
          onend: (() => void) | null;
        }>;
      };
    };
    const instance = scope.__fakeSpeech.instances[scope.__fakeSpeech.instances.length - 1];
    const result = Object.assign([{ transcript: "buy milk tomorrow" }], { isFinal: true });
    instance.onresult?.({ resultIndex: 0, results: [result] });
  });
  await expect(panel.getByTestId("agent-input")).toHaveValue("buy milk tomorrow");
  // Silence auto-stops listening.
  await expect(panel.getByText("Listening…")).toBeHidden({ timeout: 6000 });
  expect(providerRequests).toBe(requestsBefore);

  await mic.click();
  await expect(panel.getByText("Listening…")).toBeVisible();
  await panel.evaluate(() => {
    const scope = window as unknown as {
      __fakeSpeech: {
        instances: Array<{
          onend: (() => void) | null;
          onerror: ((event: { error: string }) => void) | null;
        }>;
      };
    };
    const instance = scope.__fakeSpeech.instances[scope.__fakeSpeech.instances.length - 1];
    instance.onerror?.({ error: "not-allowed" });
    instance.onend?.();
  });
  await expect(
    panel.getByText(
      "Microphone access is blocked. Allow it in your browser settings and try again.",
    ),
  ).toBeVisible();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
});

test("shows a plain setup card when no model is configured", async ({ page }) => {
  resetAgentState();
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  const card = panel.getByTestId("agent-setup-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Set up a model");
  await expect(card.getByRole("link", { name: "Open model settings" })).toHaveAttribute(
    "href",
    "/settings/agent",
  );
  await expect(panel.getByTestId("agent-input")).toHaveCount(0);
});
