import http from "node:http";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  openAgentOptionsMenu,
  resetAgentState,
  todayISO,
  uniqueName,
  withE2eDb,
} from "./helpers";

type Scenario = "habit" | "expense" | "text";

let providerUrl = "";
let scenario: Scenario = "text";
let activeAccount = "";
let activeCategory = "Food";
let expenseNote = "Auto expense e2e";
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
  if (!body.tools || body.tools.length === 0) return completion("OK");
  const last = messages[messages.length - 1];
  if (!last) return completion("OK");
  if (last.role === "tool") {
    if (scenario === "habit") return completion("Logged Meditation.");
    if (scenario === "expense") return completion("I drafted the expense. Confirm it to record it.");
    return completion("All set.");
  }
  if (scenario === "habit") {
    return completion(null, [{ name: "log_habit", args: { habit: "Meditation", value: 1 } }]);
  }
  if (scenario === "expense") {
    return completion(null, [
      {
        name: "add_expense",
        args: {
          amount: 120,
          account: activeAccount,
          category: activeCategory,
          date: "today",
          note: expenseNote,
        },
      },
    ]);
  }
  return completion("All set.");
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
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from trackers where id = ?").run("e2e-meditation");
  });
  providerServer.closeAllConnections?.();
  await new Promise<void>((resolve) => providerServer.close(() => resolve()));
});

function createAlertAccount(name: string): {
  id: string;
  categoryId: string;
  categoryName: string;
} {
  const id = `e2e-checkin-${randomUUID()}`;
  const category = withE2eDb((sqlite) => {
    const row = sqlite
      .prepare("select id, name from fin_categories where type = 'expense' order by sort_order limit 1")
      .get() as { id: string; name: string } | undefined;
    if (!row) throw new Error("Missing expense category");
    sqlite
      .prepare(
        `insert into fin_accounts
          (id, name, type, institution, last4, opening_balance_paise, opening_date, color, archived, sort_order)
         values (?, ?, 'savings', 'Synthetic Bank', '4321', 5000000, ?, 'blue', 0, 0)`,
      )
      .run(id, name, todayISO());
    return row;
  });
  return { id, categoryId: category.id, categoryName: category.name };
}

function insertAlert(accountId: string, categoryId: string, narration: string): void {
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        `insert into alert_inbox
          (id, message_id, received_at, txn_date, bank, sender, account_id, amount_paise, type, narration, reference, category_id, status)
         values (?, ?, ?, ?, 'hdfc', 'alerts@hdfcbank.net', ?, 45000, 'expense', ?, '123456789012', ?, 'pending')`,
      )
      .run(
        `alert-${randomUUID()}`,
        `msg-${randomUUID()}`,
        Date.now(),
        todayISO(),
        accountId,
        narration,
        categoryId,
      );
  });
}

function meditationLoggedToday(): boolean {
  return withE2eDb((sqlite) => {
    const row = sqlite
      .prepare(
        `select tracker_logs.id from tracker_logs
         join trackers on trackers.id = tracker_logs.tracker_id
         where trackers.name = 'Meditation' and tracker_logs.date = ? and tracker_logs.value > 0
         limit 1`,
      )
      .get(todayISO());
    return Boolean(row);
  });
}

async function configureModelForm(page: Page): Promise<void> {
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
  await page.getByLabel("API key").fill("sk-e2e-checkin-key-1234");
  await page.getByLabel("Daily call cap").fill("50");
  await page.getByRole("button", { name: "Save model settings" }).click();
  await expect(page.getByTestId("agent-key-status")).toContainText("•••• 1234");
}

async function setAutoApplyTool(page: Page, label: string, checked: boolean): Promise<void> {
  const box = page.getByRole("checkbox", { name: `Auto-apply ${label}` });
  await expect(box).toBeVisible();
  if ((await box.isChecked()) !== checked) {
    await box.click();
    await expect(box).toBeChecked({ checked });
    await page.waitForLoadState("networkidle");
  }
}

test("auto-apply logs a habit with Undo, asks for an expense, deep link prefills and alert suggestion confirms", async ({
  page,
}) => {
  resetAgentState({ trackerLogs: true, transactionNoteLike: "%e2e%", alertInbox: "all" });
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert or ignore into trackers (id, name, kind, unit) values ('e2e-meditation', 'Meditation', 'bool', '')",
      )
      .run();
  });
  activeAccount = uniqueName("Checkin Account");
  const { id: accountId, categoryId, categoryName } = createAlertAccount(activeAccount);
  activeCategory = categoryName;
  expenseNote = uniqueName("Auto expense e2e");
  scenario = "habit";

  await configureModelForm(page);
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Apply simple changes without asking" })).toBeVisible();
  await expect(page.getByText("Always asks first")).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: "Auto-apply Add an expense" })).toHaveCount(0);
  await expect(
    page.getByRole("switch", { name: "Apply simple changes without asking" }),
  ).toHaveAttribute("aria-checked", "false");

  // Enable auto-apply for habits only.
  await setAutoApplyTool(page, "Add a win", false);
  await setAutoApplyTool(page, "Append journal", false);
  await setAutoApplyTool(page, "Add a task", false);
  await setAutoApplyTool(page, "Complete a task", false);
  await setAutoApplyTool(page, "Reschedule a task", false);
  await setAutoApplyTool(page, "Log a workout", false);
  await page
    .getByRole("switch", { name: "Apply simple changes without asking" })
    .click();
  await expect(
    page.getByRole("switch", { name: "Apply simple changes without asking" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Ask the agent to log a habit: auto-applied with an inline Done + Undo line.
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Ask Lifevels" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  const pauseMenu = await openAgentOptionsMenu(page);
  const pauseSwitch = pauseMenu.getByRole("switch", { name: "Pause agent" });
  await expect(pauseSwitch).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
  await expect(pauseMenu).toBeHidden();
  await panel.getByTestId("agent-input").fill("log meditation");
  await panel.getByRole("button", { name: "Send message" }).click();
  await expect(panel.getByText("Logged Meditation.")).toBeVisible();
  const appliedLine = panel.getByTestId("auto-applied-line");
  await expect(appliedLine).toBeVisible();
  await expect(appliedLine).toContainText("Done.");
  await expect(appliedLine.getByRole("button", { name: /^Undo/ })).toBeVisible();
  expect(meditationLoggedToday()).toBe(true);

  await appliedLine.getByRole("button", { name: /^Undo/ }).click();
  await expect(panel.getByText("Undone. The change was reversed.")).toBeVisible();
  expect(meditationLoggedToday()).toBe(false);

  // Expense still asks first even with auto-apply on.
  scenario = "expense";
  await panel.getByTestId("agent-input").fill(`spent 120 on a taxi from ${activeAccount}`);
  await panel.getByRole("button", { name: "Send message" }).click();
  await expect(panel.getByText("I drafted the expense. Confirm it to record it.")).toBeVisible();
  const cards = panel.locator('[data-testid^="proposal-card-"]');
  const expenseCard = cards.filter({ hasText: "Add expense: ₹120.00" });
  await expect(expenseCard).toBeVisible();
  await expect(expenseCard).toContainText("Money");
  await expect(expenseCard.getByRole("button", { name: /^Confirm/ })).toBeVisible();
  const transactionBefore = withE2eDb((sqlite) => {
    const row = sqlite.prepare("select count(*) as count from transactions where note = ?").get(expenseNote) as { count: number };
    return row.count;
  });
  expect(transactionBefore).toBe(0);
  await panel.getByRole("button", { name: "Close assistant" }).click();

  // Pause switch in the header turns auto-apply off instantly.
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Ask Lifevels" }).click();
  const reopenedMenu = await openAgentOptionsMenu(page);
  const reopenedPause = reopenedMenu.getByRole("switch", { name: "Pause agent" });
  await expect(reopenedPause).toHaveAttribute("aria-checked", "false");
  await reopenedPause.click();
  await expect(reopenedPause).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(reopenedMenu).toBeHidden();
  await panel.getByRole("button", { name: "Close assistant" }).click();

  // Deep link opens the panel with the prefilled message and gap chips.
  await page.goto("/dashboard?agent=checkin");
  const checkinPanel = page.getByTestId("agent-panel");
  await expect(checkinPanel).toBeVisible();
  await expect(checkinPanel.getByTestId("agent-input")).toHaveValue("Here is what I did today:");
  await expect(checkinPanel.getByTestId("checkin-chips")).toBeVisible();
  await checkinPanel.getByRole("button", { name: "Close assistant" }).click();

  // A clean alert becomes a suggested entry, and Confirm marks the alert handled.
  insertAlert(accountId, categoryId, "UPI-P2M/SYNTHETIC CAFE/syntheticcafe@icici");
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Suggested from your alerts" })).toBeVisible();
  const suggestedCard = page
    .locator('[data-testid^="proposal-card-"]')
    .filter({ hasText: "Add expense: ₹450.00" });
  await expect(suggestedCard).toBeVisible();
  await expect(suggestedCard).toContainText("Money");
  await suggestedCard.getByRole("button", { name: /^Confirm/ }).click();
  await expect(suggestedCard).toHaveCount(0);

  let alertRow: { status: string; transaction_id: string | null } | undefined;
  await expect
    .poll(() => {
      alertRow = withE2eDb((sqlite) => {
        return sqlite
          .prepare("select status, transaction_id from alert_inbox order by created_at desc limit 1")
          .get() as { status: string; transaction_id: string | null } | undefined;
      });
      return alertRow?.status;
    })
    .toBe("accepted");
  expect(alertRow?.transaction_id).toBeTruthy();
  const suggestedTx = withE2eDb((sqlite) => {
    const row = sqlite
      .prepare("select amount_paise, note from transactions where id = ?")
      .get(alertRow?.transaction_id) as { amount_paise: number; note: string } | undefined;
    return row;
  });
  expect(suggestedTx).toMatchObject({ amount_paise: 45000 });
  expect(suggestedTx?.note).toContain("SYNTHETIC CAFE");
});
