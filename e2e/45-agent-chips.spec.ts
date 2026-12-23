import crypto from "node:crypto";
import http from "node:http";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { collectAxeFindings, injectAxe } from "../scripts/ui-audit/checks";
import { resetAgentState, todayISO, uniqueName, withE2eDb } from "./helpers";

const E2E_SECRET = "e2e-session-secret-please-change-0123456789abcdef";
const ASK_TRIGGER = "spent 300 on stuff";
const NOTE = "stuff";
const ASK_QUESTION = "Which account should I use?";

type ProviderMessage = { role: string; content?: string | null };
type ProviderBody = { messages?: ProviderMessage[]; tools?: unknown[] };

function encryptAgentKey(plaintext: string, secret = E2E_SECRET): string {
  const key = Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(secret, "utf8"),
      Buffer.alloc(0),
      Buffer.from("planvell-agent-key-v1", "utf8"),
      32,
    ),
  );
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

function upsertSetting(
  sqlite: import("better-sqlite3").Database,
  key: string,
  value: string,
) {
  sqlite
    .prepare(
      "insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value, updated_at = unixepoch() * 1000",
    )
    .run(key, value);
}

function seedModelSettings(baseUrl: string): void {
  const apiKey = "sk-e2e-chips-key-1234";
  withE2eDb((sqlite) => {
    upsertSetting(sqlite, "agent.provider", "openai_compatible");
    upsertSetting(sqlite, "agent.model", "fake-model");
    upsertSetting(sqlite, "agent.base_url", `${baseUrl}/v1`);
    upsertSetting(sqlite, "agent.daily_cap", "50");
    upsertSetting(sqlite, "agent.enabled", "true");
    upsertSetting(sqlite, "agent.key_enc", encryptAgentKey(apiKey));
    upsertSetting(sqlite, "agent.key_last4", apiKey.slice(-4));
  });
}

function seedVoiceSettings(input: { engine: "on-device" | "browser" | "off"; autoSend?: boolean }): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from settings where key like 'voice.%'").run();
    upsertSetting(sqlite, "voice.engine", input.engine);
    upsertSetting(sqlite, "voice.model", "whisper-base");
    upsertSetting(sqlite, "voice.language", "en");
    upsertSetting(sqlite, "voice.auto_send", input.autoSend ? "true" : "false");
  });
}

async function installSpeechStub(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scope = window as unknown as {
      __fakeSpeech: {
        instances: Array<{
          onresult: ((event: unknown) => void) | null;
          onend: (() => void) | null;
          start: () => void;
        }>;
      };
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
        scope.__fakeSpeech.instances.push(this);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      value: FakeSpeechRecognition,
      configurable: true,
    });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      value: FakeSpeechRecognition,
      configurable: true,
    });
  });
}

function seedAccount(name: string, type: "savings" | "credit_card" = "savings"): void {
  withE2eDb((sqlite) => {
    const sort = sqlite
      .prepare("select coalesce(max(sort_order), 0) as value from fin_accounts")
      .get() as { value: number };
    sqlite
      .prepare(
        `insert into fin_accounts
          (id, name, type, opening_balance_paise, opening_date, color, sort_order)
         values (?, ?, ?, 100000, ?, 'gray', ?)`,
      )
      .run(crypto.randomUUID(), name, type, todayISO(), sort.value + 1);
  });
}

type CompletionCall = { name: string; args: Record<string, unknown> };

function completion(
  callIndex: number,
  content: string | null,
  toolCalls?: CompletionCall[],
): Record<string, unknown> {
  const message: Record<string, unknown> = { role: "assistant", content };
  if (toolCalls && toolCalls.length > 0) {
    message.tool_calls = toolCalls.map((call, index) => ({
      id: `call_${callIndex}_${index}`,
      type: "function",
      function: { name: call.name, arguments: JSON.stringify(call.args) },
    }));
  }
  return {
    id: `cmpl_${callIndex}`,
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

async function startProvider(
  handler: (body: ProviderBody, callIndex: number) => Record<string, unknown>,
): Promise<{ url: string; close: () => Promise<void> }> {
  let calls = 0;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      let body: ProviderBody = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as ProviderBody;
      } catch {
        body = {};
      }
      calls += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(handler(body, calls)));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

function askDrivenHandler(input: {
  accountA: string;
  accountB: string;
  note?: string;
  proposalId?: () => string;
}): (body: ProviderBody, callIndex: number) => Record<string, unknown> {
  const note = input.note ?? "stuff";
  return (body, callIndex) => {
    const messages = body.messages ?? [];
    const last = messages[messages.length - 1] ?? ({} as ProviderMessage);
    if (!body.tools || body.tools.length === 0) return completion(callIndex, "OK");
    if (last.role === "tool") {
      const toolText = typeof last.content === "string" ? last.content : "";
      if (toolText.includes("updated proposal")) {
        return completion(callIndex, "Updated it. Confirm to record it.");
      }
      return completion(callIndex, "I drafted the expense. Confirm it to record it.");
    }
    const text = typeof last.content === "string" ? last.content.trim() : "";
    if (last.role === "user" && text === ASK_TRIGGER) {
      return completion(callIndex, null, [
        {
          name: "ask_user",
          args: {
            question: ASK_QUESTION,
            options: [input.accountA, input.accountB],
            field: "account",
          },
        },
      ]);
    }
    if (last.role === "user" && text === input.accountA) {
      return completion(callIndex, null, [
        {
          name: "add_expense",
          args: {
            amount: 300,
            account: input.accountA,
            category: "Food",
            date: "today",
            note,
          },
        },
      ]);
    }
    if (last.role === "user" && text === input.accountB) {
      return completion(callIndex, null, [
        {
          name: "add_expense",
          args: {
            amount: 300,
            account: input.accountB,
            category: "Food",
            date: "today",
            note,
          },
        },
      ]);
    }
    if (last.role === "user" && /make it 350/i.test(text) && input.proposalId) {
      return completion(callIndex, null, [
        {
          name: "update_proposal",
          args: { id: input.proposalId(), changes: { amount: 350 } },
        },
      ]);
    }
    return completion(callIndex, "All set.");
  };
}

async function openPanel(page: Page): Promise<Locator> {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("agent-input")).toBeVisible();
  return panel;
}

async function sendMessage(panel: Locator, text: string): Promise<void> {
  await panel.getByTestId("agent-input").fill(text);
  await panel.getByRole("button", { name: "Send message" }).click();
}

function proposedIdFor(note: string): string {
  return withE2eDb((sqlite) => {
    const row = sqlite
      .prepare(
        "select id from agent_actions where tool = 'add_expense' and json_extract(input_json, '$.note') = ? order by created_at desc limit 1",
      )
      .get(note) as { id: string } | undefined;
    return row?.id ?? "";
  });
}

function transactionFor(note: string): { amount_paise: number; account: string; type: string; id: string } | undefined {
  return withE2eDb((sqlite) => {
    return sqlite
      .prepare("select amount_paise, account, type, id from transactions where note = ?")
      .get(note) as { amount_paise: number; account: string; type: string; id: string } | undefined;
  });
}

function actionRow(id: string): { status: string; preview_json: string; input_json: string } | undefined {
  return withE2eDb((sqlite) => {
    return sqlite
      .prepare("select status, preview_json, input_json from agent_actions where id = ?")
      .get(id) as { status: string; preview_json: string; input_json: string } | undefined;
  });
}

function clearTransactions(note: string): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from transactions where note = ?").run(note);
  });
}

test("tapping a chip sends exactly its label, shows the assumed line and persists after reload", async ({
  page,
}) => {
  resetAgentState();
  clearTransactions(NOTE);
  const note = NOTE;
  const accountA = uniqueName("Chips Alpha");
  const accountB = uniqueName("Chips Beta");
  seedAccount(accountA);
  seedAccount(accountB);
  const provider = await startProvider(askDrivenHandler({ accountA, accountB, note }));
  try {
    seedModelSettings(provider.url);
    const panel = await openPanel(page);
    await sendMessage(panel, ASK_TRIGGER);

    const group = panel.getByRole("group", { name: ASK_QUESTION });
    await expect(group).toBeVisible();
    const optionA = group.getByRole("button", { name: accountA });
    const optionB = group.getByRole("button", { name: accountB });
    const other = group.getByRole("button", { name: "Other…" });
    await expect(optionA).toBeVisible();
    await expect(optionB).toBeVisible();
    await expect(other).toBeVisible();

    for (const button of [optionA, optionB, other]) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
    }

    await other.click();
    await expect(panel.getByTestId("agent-input")).toBeFocused();
    await expect(panel.getByText("Which account should I use?").first()).toBeVisible();

    await optionA.click();
    const card = panel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹300.00" });
    await expect(card).toBeVisible();
    await expect(card).toContainText(accountA);
    await expect(card.getByTestId("assumed-tag")).toHaveText("Assumed");
    await expect(card).toContainText("Amount");
    await expect(card).toContainText("₹300.00");
    await expect(card).toContainText("Date");
    // Tapping a chip only sends text: nothing is saved until Confirm.
    expect(transactionFor(note)).toBeUndefined();

    // Chips become inert and show the sent option once a later user message exists.
    const inertGroup = panel.getByRole("group", { name: ASK_QUESTION });
    await expect(inertGroup.getByRole("button", { name: accountA })).toBeDisabled();
    await expect(inertGroup.getByRole("button", { name: accountA })).toHaveAttribute(
      "data-state",
      "sent",
    );
    await expect(inertGroup.getByRole("button", { name: accountB })).toBeDisabled();
    await expect(inertGroup.getByRole("button", { name: "Other…" })).toBeDisabled();

    // Reloading the page loads the persisted conversation with the same chip state.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Ask Planvell" }).click();
    const reloadedPanel = page.getByTestId("agent-panel");
    await expect(reloadedPanel).toBeVisible();
    const reloadedCard = reloadedPanel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹300.00" });
    await expect(reloadedCard).toBeVisible();
    const reloadedGroup = reloadedPanel.getByRole("group", { name: ASK_QUESTION });
    await expect(reloadedGroup.getByRole("button", { name: accountA })).toBeDisabled();
    await expect(reloadedGroup.getByRole("button", { name: accountA })).toHaveAttribute(
      "data-state",
      "sent",
    );
    await expect(reloadedGroup.getByRole("button", { name: accountB })).toBeDisabled();

    await reloadedCard.getByRole("button", { name: /^Confirm/ }).click();
    await expect(reloadedCard).toContainText("Applied.");
    const transaction = transactionFor(note);
    expect(transaction).toMatchObject({
      amount_paise: 30000,
      account: accountA,
      type: "expense",
    });
    const cardTestId = await reloadedCard.getAttribute("data-testid");
    const actionId = cardTestId?.replace("proposal-card-", "") ?? "";
    expect(actionRow(actionId)?.status).toBe("applied");
  } finally {
    await provider.close();
  }
});

test("keyboard roving focus moves between chips and Enter sends the focused option", async ({
  page,
}) => {
  resetAgentState();
  clearTransactions(NOTE);
  const note = NOTE;
  const accountA = uniqueName("Chips Key A");
  const accountB = uniqueName("Chips Key B");
  seedAccount(accountA);
  seedAccount(accountB);
  const provider = await startProvider(askDrivenHandler({ accountA, accountB, note }));
  try {
    seedModelSettings(provider.url);
    const panel = await openPanel(page);
    await sendMessage(panel, ASK_TRIGGER);
    const group = panel.getByRole("group", { name: ASK_QUESTION });
    const optionA = group.getByRole("button", { name: accountA });
    const optionB = group.getByRole("button", { name: accountB });
    const other = group.getByRole("button", { name: "Other…" });
    await expect(optionA).toHaveAttribute("tabindex", "0");
    await expect(optionB).toHaveAttribute("tabindex", "-1");

    await optionA.focus();
    await page.keyboard.press("ArrowRight");
    await expect(optionB).toBeFocused();
    await expect(optionB).toHaveAttribute("tabindex", "0");
    await expect(optionA).toHaveAttribute("tabindex", "-1");
    await page.keyboard.press("End");
    await expect(other).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(optionA).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(other).toBeFocused();
    await page.keyboard.press("Home");
    await expect(optionA).toBeFocused();

    await optionB.focus();
    await page.keyboard.press("Enter");
    const card = panel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹300.00" });
    await expect(card).toBeVisible();
    await expect(card).toContainText(accountB);
    await expect(
      panel.getByRole("log").locator("p").filter({ hasText: accountB }).last(),
    ).toBeVisible();
  } finally {
    await provider.close();
  }
});

test("Space activates the focused chip", async ({ page }) => {
  resetAgentState();
  clearTransactions(NOTE);
  const note = NOTE;
  const accountA = uniqueName("Chips Space A");
  const accountB = uniqueName("Chips Space B");
  seedAccount(accountA);
  seedAccount(accountB);
  const provider = await startProvider(askDrivenHandler({ accountA, accountB, note }));
  try {
    seedModelSettings(provider.url);
    const panel = await openPanel(page);
    await sendMessage(panel, ASK_TRIGGER);
    const group = panel.getByRole("group", { name: ASK_QUESTION });
    const optionA = group.getByRole("button", { name: accountA });
    await optionA.focus();
    await page.keyboard.press("Space");
    const card = panel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹300.00" });
    await expect(card).toBeVisible();
    await expect(card).toContainText(accountA);
  } finally {
    await provider.close();
  }
});

test("update_proposal shows a temporary Updated mark and the inline Change action focuses the field", async ({
  page,
}) => {
  resetAgentState();
  clearTransactions(NOTE);
  const note = NOTE;
  const accountA = uniqueName("Chips Update A");
  const accountB = uniqueName("Chips Update B");
  seedAccount(accountA);
  seedAccount(accountB);
  let proposalId = "";
  const provider = await startProvider(
    askDrivenHandler({ accountA, accountB, note, proposalId: () => proposalId }),
  );
  try {
    seedModelSettings(provider.url);
    const panel = await openPanel(page);
    await sendMessage(panel, ASK_TRIGGER);
    const group = panel.getByRole("group", { name: ASK_QUESTION });
    await group.getByRole("button", { name: accountA }).click();
    const card = panel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹300.00" });
    await expect(card).toBeVisible();
    proposalId = proposedIdFor(note);
    expect(proposalId).not.toBe("");

    await sendMessage(panel, "make it 350");
    const updatedCard = panel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹350.00" });
    await expect(updatedCard).toBeVisible();
    await expect(panel.locator('[data-testid^="proposal-card-"]')).toHaveCount(1);
    await expect(updatedCard.getByTestId("proposal-updated")).toBeVisible();
    await expect(updatedCard.getByTestId("proposal-updated")).toContainText("Updated");
    await expect(updatedCard.getByTestId("assumed-tag")).toHaveText("Assumed");
    await expect(updatedCard).toContainText("Category");
    await expect(updatedCard).toContainText("Food");
    await expect(updatedCard.getByTestId("proposal-updated")).toBeHidden({ timeout: 7000 });

    // The inline Change button on the assumed line opens the edit sheet on that field.
    await updatedCard.getByRole("button", { name: "Change Category" }).click();
    const sheet = page.getByRole("dialog", { name: "Edit change" });
    await expect(sheet).toBeVisible();
    const categoryInput = sheet.getByLabel("Category");
    await expect(categoryInput).toBeFocused();
    await categoryInput.fill("Groceries");
    await sheet.getByRole("button", { name: "Save changes" }).click();
    await expect(sheet).toBeHidden();
    await expect(updatedCard).toContainText("Groceries");
    await expect(updatedCard.getByTestId("assumed-tag")).toHaveCount(0);
    await expect(updatedCard).toContainText("₹350.00");
    await expect(updatedCard).toContainText(accountA);
    await expect(updatedCard.getByTestId("proposal-updated")).toBeVisible();

    await updatedCard.getByRole("button", { name: /^Confirm/ }).click();
    await expect(updatedCard).toContainText("Applied.");
    expect(transactionFor(note)).toMatchObject({
      amount_paise: 35000,
      account: accountA,
      type: "expense",
    });
  } finally {
    await provider.close();
  }
});

test("a 390 px mobile run answers a question by chip without overflow", async ({ page }) => {
  resetAgentState();
  clearTransactions(NOTE);
  const note = NOTE;
  const accountA = uniqueName("Chips Mobile With A Long Name");
  const accountB = uniqueName("Chips Mobile With B Long Name");
  seedAccount(accountA);
  seedAccount(accountB);
  const provider = await startProvider(askDrivenHandler({ accountA, accountB, note }));
  try {
    seedModelSettings(provider.url);
    await page.setViewportSize({ width: 390, height: 844 });
    const panel = await openPanel(page);
    await sendMessage(panel, ASK_TRIGGER);
    const group = panel.getByRole("group", { name: ASK_QUESTION });
    await expect(group).toBeVisible();
    const fits = await page.evaluate(() => {
      const panelEl = document.querySelector<HTMLElement>('[data-testid="agent-panel"]');
      return {
        doc: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        panelScroll: panelEl?.scrollWidth ?? 0,
        panelClient: panelEl?.clientWidth ?? 0,
      };
    });
    expect(fits.doc).toBeLessThanOrEqual(390 + 1);
    expect(fits.panelScroll).toBeLessThanOrEqual(fits.panelClient + 1);
    const optionA = group.getByRole("button", { name: accountA });
    const box = await optionA.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(43.5);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390 + 1);
    await optionA.click();
    const card = panel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹300.00" });
    await expect(card).toBeVisible();
    const afterFits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(afterFits).toBe(true);
  } finally {
    await provider.close();
  }
});

type SeedMessage = {
  role: "user" | "assistant";
  content: string;
  proposalIds?: string[];
  meta?: Record<string, unknown> | null;
};

function seedConversation(
  conversationId: string,
  input: {
    messages: SeedMessage[];
    actions?: Array<{
      id: string;
      tool: string;
      input: Record<string, unknown>;
      preview: Record<string, unknown>;
      status?: string;
    }>;
  },
): void {
  const now = Date.now();
  withE2eDb((sqlite) => {
    const insertMessage = sqlite.prepare(
      `insert into agent_messages
        (id, conversation_id, role, content, proposal_ids_json, meta_json, created_at)
       values (?, ?, ?, ?, ?, ?, ?)`,
    );
    input.messages.forEach((message, index) => {
      insertMessage.run(
        `${conversationId}-m${index}`,
        conversationId,
        message.role,
        message.content,
        JSON.stringify(message.proposalIds ?? []),
        message.meta ? JSON.stringify(message.meta) : null,
        now - 10_000 + index * 1_000,
      );
    });
    const insertAction = sqlite.prepare(
      `insert into agent_actions
        (id, source, tool, input_json, preview_json, status, fingerprint, created_at)
       values (?, 'chat', ?, ?, ?, ?, ?, ?)`,
    );
    for (const action of input.actions ?? []) {
      insertAction.run(
        action.id,
        action.tool,
        JSON.stringify(action.input),
        JSON.stringify(action.preview),
        action.status ?? "proposed",
        action.id,
        now - 5_000,
      );
    }
  });
}

async function prepareConversationPage(
  page: Page,
  conversationId: string,
  theme: "light" | "dark",
): Promise<void> {
  await page.goto("/dashboard");
  await page.evaluate(
    ({ theme: nextTheme, id }) => {
      window.localStorage.setItem("theme", nextTheme);
      window.localStorage.setItem("planner:agent:conversation", id);
    },
    { theme, id: conversationId },
  );
  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
    .toBe(theme === "dark");
  await page.locator("[data-agent-launcher]").click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("agent-input")).toBeVisible();
}

test("Answer by voice starts voice from the chips, keeps the draft and auto-sends the answer", async ({
  page,
}) => {
  resetAgentState();
  clearTransactions(NOTE);
  const accountA = uniqueName("Chips Voice A");
  const accountB = uniqueName("Chips Voice B");
  seedAccount(accountA);
  seedAccount(accountB);
  const provider = await startProvider((body, callIndex) => {
    const messages = body.messages ?? [];
    const last = messages[messages.length - 1] ?? ({} as ProviderMessage);
    if (!body.tools || body.tools.length === 0) return completion(callIndex, "OK");
    if (last.role === "tool") {
      return completion(callIndex, "I drafted the expense. Confirm it to record it.");
    }
    const text = typeof last.content === "string" ? last.content : "";
    if (last.role === "user" && text.includes(ASK_TRIGGER)) {
      return completion(callIndex, null, [
        {
          name: "ask_user",
          args: { question: ASK_QUESTION, options: [accountA, accountB], field: "account" },
        },
      ]);
    }
    if (last.role === "user" && text.includes(accountA)) {
      return completion(callIndex, null, [
        {
          name: "add_expense",
          args: {
            amount: 300,
            account: accountA,
            category: "Food",
            date: "today",
            note: "stuff",
          },
        },
      ]);
    }
    return completion(callIndex, "All set.");
  });
  try {
    seedModelSettings(provider.url);
    seedVoiceSettings({ engine: "browser", autoSend: true });
    await installSpeechStub(page);
    const panel = await openPanel(page);
    await sendMessage(panel, ASK_TRIGGER);
    const group = panel.getByRole("group", { name: ASK_QUESTION });
    await expect(group).toBeVisible();
    const voiceButton = panel.getByTestId("ask-voice-answer");
    await expect(voiceButton).toHaveText("Answer by voice");
    const input = panel.getByTestId("agent-input");
    await input.fill("note ");
    await voiceButton.click();
    await expect(voiceButton).toHaveAttribute("aria-pressed", "true");
    await expect(panel.getByText("Listening…")).toBeVisible();
    await panel.evaluate((_element, transcript) => {
      const scope = window as unknown as {
        __fakeSpeech: {
          instances: Array<{
            onresult: ((event: unknown) => void) | null;
            onend: (() => void) | null;
          }>;
        };
      };
      const instance = scope.__fakeSpeech.instances[scope.__fakeSpeech.instances.length - 1];
      const result = Object.assign([{ transcript }], { isFinal: true });
      instance.onresult?.({ resultIndex: 0, results: [result] });
      instance.onend?.();
    }, accountA);
    const card = panel
      .locator('[data-testid^="proposal-card-"]')
      .filter({ hasText: "Add expense: ₹300.00" });
    await expect(card).toBeVisible();
    await expect(card).toContainText(accountA);
    await expect(panel.getByRole("log").locator("p").filter({ hasText: "note " }).last()).toContainText(
      accountA,
    );
    await expect(panel.getByTestId("agent-input")).toHaveValue("");
  } finally {
    await provider.close();
  }
});

test("axe and 390/1280 layout pass on the panel with active chips and an assumed card", async ({
  page,
}) => {
  test.setTimeout(240_000);
  resetAgentState();
  const accountA = uniqueName("Chips Axe A");
  const accountB = uniqueName("Chips Axe B");
  seedAccount(accountA);
  seedAccount(accountB);
  seedModelSettings("http://127.0.0.1:9");

  const askConversation = "e2e-chips-ask";
  seedConversation(askConversation, {
    messages: [
      { role: "user", content: ASK_TRIGGER },
      {
        role: "assistant",
        content: `${ASK_QUESTION}\nOptions: ${accountA}, ${accountB}`,
        meta: {
          asks: [
            { question: ASK_QUESTION, options: [accountA, accountB], field: "account" },
          ],
          pending: { request: ASK_TRIGGER, missing: ["account"] },
        },
      },
    ],
  });

  const assumedConversation = "e2e-chips-assumed";
  const actionId = "e2e-chips-axe-action";
  seedConversation(assumedConversation, {
    messages: [
      { role: "user", content: ASK_TRIGGER },
      {
        role: "assistant",
        content: `${ASK_QUESTION}\nOptions: ${accountA}, ${accountB}`,
        meta: {
          asks: [
            { question: ASK_QUESTION, options: [accountA, accountB], field: "account" },
          ],
          pending: { request: ASK_TRIGGER, missing: ["account"] },
        },
      },
      { role: "user", content: accountA },
      {
        role: "assistant",
        content: "I drafted the expense. Confirm it to record it.",
        proposalIds: [actionId],
      },
    ],
    actions: [
      {
        id: actionId,
        tool: "add_expense",
        input: { amount: 300, account: accountA, category: "Food", date: todayISO(), note: "stuff" },
        preview: {
          title: "Add expense: ₹300.00",
          lines: [
            "Amount: ₹300.00",
            "Type: expense",
            `Account: ${accountA}`,
            "Category: Food (assumed)",
            `Date: ${todayISO()}`,
            "Note: stuff",
          ],
          risk: "money",
          assumed: ["category"],
        },
      },
    ],
  });

  for (const theme of ["light", "dark"] as const) {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 900 },
    ] as const) {
      await page.setViewportSize(viewport);
      await prepareConversationPage(page, askConversation, theme);
      const panel = page.getByTestId("agent-panel");
      const group = panel.getByRole("group", { name: ASK_QUESTION });
      await expect(group).toBeVisible();
      await expect(group.getByRole("button", { name: accountA })).toBeEnabled();
      const overflow = await page.evaluate(() => {
        const panelEl = document.querySelector<HTMLElement>('[data-testid="agent-panel"]');
        return {
          doc: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
          panelScroll: panelEl?.scrollWidth ?? 0,
          panelClient: panelEl?.clientWidth ?? 0,
        };
      });
      expect(overflow.doc).toBeLessThanOrEqual(viewport.width + 1);
      expect(overflow.panelScroll).toBeLessThanOrEqual(overflow.panelClient + 1);
      await page.waitForTimeout(250);
      await injectAxe(page);
      const askFindings = await collectAxeFindings(page);
      expect(askFindings, `${theme} ${viewport.width}px active chips`).toEqual([]);
      await panel.getByRole("button", { name: "Close assistant" }).click();
      await expect(panel).toBeHidden();

      await prepareConversationPage(page, assumedConversation, theme);
      const assumedPanel = page.getByTestId("agent-panel");
      const card = assumedPanel.getByTestId(`proposal-card-${actionId}`);
      await expect(card).toBeVisible();
      await expect(card.getByTestId("assumed-tag")).toBeVisible();
      const assumedGroup = assumedPanel.getByRole("group", { name: ASK_QUESTION });
      await expect(assumedGroup.getByRole("button", { name: accountA })).toBeDisabled();
      const assumedOverflow = await page.evaluate(() => {
        const panelEl = document.querySelector<HTMLElement>('[data-testid="agent-panel"]');
        return {
          doc: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
          panelScroll: panelEl?.scrollWidth ?? 0,
          panelClient: panelEl?.clientWidth ?? 0,
        };
      });
      expect(assumedOverflow.doc).toBeLessThanOrEqual(viewport.width + 1);
      expect(assumedOverflow.panelScroll).toBeLessThanOrEqual(assumedOverflow.panelClient + 1);
      await page.waitForTimeout(250);
      await injectAxe(page);
      const assumedFindings = await collectAxeFindings(page);
      expect(assumedFindings, `${theme} ${viewport.width}px assumed card`).toEqual([]);
      await assumedPanel.getByRole("button", { name: "Close assistant" }).click();
      await expect(assumedPanel).toBeHidden();
    }
  }
});
