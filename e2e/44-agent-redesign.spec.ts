import crypto from "node:crypto";
import http from "node:http";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { collectAxeFindings, injectAxe } from "../scripts/ui-audit/checks";
import { resetAgentState, withE2eDb } from "./helpers";

const E2E_SECRET = "e2e-session-secret-please-change-0123456789abcdef";
const CONVERSATION_ID = "e2e-redesign";

let providerUrl = "";
const providerServer = http.createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: "cmpl_redesign",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            finish_reason: "stop",
            message: { role: "assistant", content: "All set." },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
    );
  });
});

test.beforeAll(async () => {
  await new Promise<void>((resolve) => providerServer.listen(0, "127.0.0.1", () => resolve()));
  const address = providerServer.address();
  const port = typeof address === "object" && address ? address.port : 0;
  providerUrl = `http://127.0.0.1:${port}`;
});

test.afterAll(async () => {
  providerServer.closeAllConnections?.();
  await new Promise<void>((resolve) => providerServer.close(() => resolve()));
});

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

function seedModelSettings(baseUrl: string | null = null): void {
  const apiKey = "sk-e2e-redesign-key-1234";
  withE2eDb((sqlite) => {
    upsertSetting(sqlite, "agent.provider", baseUrl ? "openai_compatible" : "openai");
    upsertSetting(sqlite, "agent.model", "fake-model");
    upsertSetting(sqlite, "agent.base_url", baseUrl ?? "");
    upsertSetting(sqlite, "agent.daily_cap", "50");
    upsertSetting(sqlite, "agent.enabled", "true");
    upsertSetting(sqlite, "agent.key_enc", encryptAgentKey(apiKey));
    upsertSetting(sqlite, "agent.key_last4", apiKey.slice(-4));
  });
}

function seedVoiceEngine(engine: "on-device" | "browser" | "off"): void {
  withE2eDb((sqlite) => {
    upsertSetting(sqlite, "voice.engine", engine);
  });
}

type SeedAction = {
  id: string;
  tool: string;
  input: Record<string, unknown>;
  preview: { title: string; lines: string[]; risk: "read" | "write" | "money" };
  status?: "proposed" | "applied";
  autoApplied?: boolean;
};

type SeedMessage = {
  role: "user" | "assistant";
  content: string;
  proposalIds?: string[];
};

function seedConversation(input: { actions?: SeedAction[]; messages?: SeedMessage[] } = {}): void {
  const now = Date.now();
  const actions = input.actions ?? [];
  const messages = input.messages ?? [];
  withE2eDb((sqlite) => {
    const insertMessage = sqlite.prepare(
      `insert into agent_messages
        (id, conversation_id, role, content, proposal_ids_json, created_at)
       values (?, ?, ?, ?, ?, ?)`,
    );
    messages.forEach((message, index) => {
      insertMessage.run(
        `${CONVERSATION_ID}-m${index}`,
        CONVERSATION_ID,
        message.role,
        message.content,
        JSON.stringify(message.proposalIds ?? []),
        now - 10_000 + index * 1_000,
      );
    });
    const insertAction = sqlite.prepare(
      `insert into agent_actions
        (id, source, tool, input_json, preview_json, status, fingerprint, created_at, applied_at, undo_json, auto_applied)
       values (?, 'chat', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const action of actions) {
      const applied = action.status === "applied";
      insertAction.run(
        action.id,
        action.tool,
        JSON.stringify(action.input),
        JSON.stringify(action.preview),
        action.status ?? "proposed",
        action.id,
        now - 5_000,
        applied ? now - 1_000 : null,
        applied ? JSON.stringify({ taskId: "seed-task" }) : null,
        action.autoApplied ? 1 : 0,
      );
    }
  });
}

const moneyAction: SeedAction = {
  id: "e2e-rd-money",
  tool: "add_expense",
  input: { amount: 450, account: "HDFC Savings", category: "Food", date: "today", note: "Lunch" },
  preview: {
    title: "Add expense: ₹450.00",
    lines: [
      "Amount: ₹450.00",
      "Account: HDFC Savings",
      "Category: Food",
      "Date: today",
      "Note: Lunch",
    ],
    risk: "money",
  },
};

const taskAction: SeedAction = {
  id: "e2e-rd-task",
  tool: "add_task",
  input: { title: "Call the dentist", dueDate: "Tomorrow", priority: "medium" },
  preview: {
    title: "Add task: Call the dentist",
    lines: ["Title: Call the dentist", "Due: Tomorrow", "Priority: Medium"],
    risk: "write",
  },
};

async function installSpeechStub(page: Page): Promise<void> {
  await page.addInitScript(() => {
    class FakeSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      maxAlternatives = 1;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        // listening until stopped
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

async function preparePage(page: Page, theme: "light" | "dark" = "light"): Promise<void> {
  await page.goto("/dashboard");
  await page.evaluate(
    ({ theme: nextTheme, id }) => {
      window.localStorage.setItem("theme", nextTheme);
      window.localStorage.setItem("planner:agent:conversation", id);
    },
    { theme, id: CONVERSATION_ID },
  );
  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
    .toBe(theme === "dark");
}

async function openPanel(page: Page): Promise<Locator> {
  const launcher = page.locator("[data-agent-launcher]");
  await expect(launcher).toBeVisible();
  await launcher.click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("agent-input")).toBeVisible();
  return panel;
}

async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

test("composer and launcher layout fit at 1280 and 390", async ({ page }) => {
  resetAgentState();
  seedModelSettings();
  seedVoiceEngine("browser");
  seedConversation();
  await installSpeechStub(page);
  await preparePage(page, "light");

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ] as const) {
    await page.setViewportSize(viewport);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    const panel = await openPanel(page);
    const composer = await boxOf(panel.getByTestId("agent-composer"));
    const mic = await boxOf(panel.getByTestId("agent-mic-button"));
    const send = await boxOf(panel.getByTestId("agent-send-button"));

    for (const control of [mic, send]) {
      expect(control.x).toBeGreaterThanOrEqual(composer.x - 0.5);
      expect(control.y).toBeGreaterThanOrEqual(composer.y - 0.5);
      expect(control.x + control.width).toBeLessThanOrEqual(composer.x + composer.width + 0.5);
      expect(control.y + control.height).toBeLessThanOrEqual(composer.y + composer.height + 0.5);
    }
    expect(composer.y + composer.height).toBeLessThanOrEqual(viewport.height + 0.5);
    expect(send.y + send.height).toBeLessThanOrEqual(viewport.height + 0.5);
    const minTarget = viewport.width <= 767 ? 43.5 : 35.5;
    expect(mic.width).toBeGreaterThanOrEqual(minTarget);
    expect(mic.height).toBeGreaterThanOrEqual(minTarget);
    expect(send.width).toBeGreaterThanOrEqual(minTarget);
    expect(send.height).toBeGreaterThanOrEqual(minTarget);
    expect(mic.width).toBeLessThanOrEqual(45);
    expect(send.width).toBeLessThanOrEqual(45);

    const overflow = await page.evaluate(() => {
      const panelEl = document.querySelector('[data-testid="agent-panel"]');
      return {
        doc: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        panelScroll: panelEl?.scrollWidth ?? 0,
        panelClient: panelEl?.clientWidth ?? 0,
      };
    });
    expect(overflow.doc).toBeLessThanOrEqual(viewport.width + 1);
    expect(overflow.panelScroll).toBeLessThanOrEqual(overflow.panelClient + 1);

    const launcher = await boxOf(page.locator("[data-agent-launcher]"));
    expect(launcher.width).toBeGreaterThanOrEqual(47);
    expect(launcher.width).toBeLessThanOrEqual(49);
    expect(launcher.height).toBeGreaterThanOrEqual(47);
    expect(launcher.height).toBeLessThanOrEqual(49);

    if (viewport.width === 390) {
      const nav = await boxOf(page.locator('nav[aria-label="Primary"]'));
      const quickAdd = await boxOf(page.locator('button[aria-label="Quick add"]'));
      expect(overlaps(launcher, nav), "launcher overlaps the bottom nav").toBe(false);
      expect(overlaps(launcher, quickAdd), "launcher overlaps quick add").toBe(false);
    } else {
      await expect(page.locator('nav[aria-label="Primary"]')).toBeHidden();
    }

    await panel.getByRole("button", { name: "Close assistant" }).click();
    await expect(panel).toBeHidden();
  }
});

test("chat options menu opens, closes with Escape and returns focus", async ({ page }) => {
  resetAgentState();
  seedModelSettings();
  seedVoiceEngine("browser");
  seedConversation({
    actions: [taskAction],
    messages: [
      { role: "user", content: "Add a task to call the dentist" },
      {
        role: "assistant",
        content: "I drafted the task. Confirm it to add it.",
        proposalIds: [taskAction.id],
      },
    ],
  });
  await installSpeechStub(page);
  await preparePage(page, "light");
  const panel = await openPanel(page);
  const trigger = panel.getByRole("button", { name: "Chat options" });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  const menu = panel.getByTestId("agent-options-menu");
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(menu.getByRole("switch", { name: "Pause agent" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "New chat" })).toBeEnabled();
  await expect(menu.getByRole("link", { name: "Agent settings" })).toHaveAttribute(
    "href",
    "/settings/agent",
  );
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(panel).toBeVisible();
});

test("suggestions send and the composer auto-grows", async ({ page }) => {
  resetAgentState();
  seedModelSettings(`${providerUrl}/v1`);
  seedVoiceEngine("browser");
  await installSpeechStub(page);
  await preparePage(page, "light");
  const panel = await openPanel(page);
  const suggestions = panel.getByTestId("agent-suggestions");
  await expect(suggestions).toBeVisible();
  for (const label of [
    "Log today's habits",
    "Add an expense",
    "What's left today?",
    "Plan my day",
  ]) {
    await expect(suggestions.getByRole("button", { name: label })).toBeVisible();
  }
  await suggestions.getByRole("button", { name: "Plan my day" }).click();
  await expect(panel.getByRole("log").getByText("Plan my day")).toBeVisible();
  await expect(panel.getByText("All set.")).toBeVisible();

  const input = panel.getByTestId("agent-input");
  await input.fill("One line");
  const oneLineHeight = (await boxOf(input)).height;
  await input.fill(Array.from({ length: 12 }, (_, index) => `Line ${index + 1}`).join("\n"));
  await expect
    .poll(async () => (await boxOf(input)).height)
    .toBeGreaterThan(oneLineHeight + 24);
  const grownHeight = (await boxOf(input)).height;
  expect(grownHeight).toBeLessThanOrEqual(162);
  const metrics = await input.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
});

test("panel is axe clean in both themes for empty, messages, money and listening states", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await installSpeechStub(page);
  const messageActions: SeedAction[] = [];
  const messageConversation: { actions?: SeedAction[]; messages?: SeedMessage[] } = {
    actions: messageActions,
    messages: [
      { role: "user", content: "What's left today?" },
      { role: "assistant", content: "You have two tasks due today and one habit left." },
    ],
  };
  const moneyConversation: { actions?: SeedAction[]; messages?: SeedMessage[] } = {
    actions: [moneyAction],
    messages: [
      { role: "user", content: "spent 450 on lunch" },
      {
        role: "assistant",
        content: "I drafted the expense. Confirm it to record it.",
        proposalIds: [moneyAction.id],
      },
    ],
  };

  for (const theme of ["light", "dark"] as const) {
    for (const state of ["empty", "messages", "money", "listening"] as const) {
      resetAgentState();
      seedModelSettings();
      if (state === "messages") seedConversation(messageConversation);
      if (state === "money") seedConversation(moneyConversation);
      if (state === "listening") seedVoiceEngine("browser");
      await preparePage(page, theme);
      const panel = await openPanel(page);
      if (state === "empty") {
        await expect(panel.getByText("How can I help?")).toBeVisible();
      } else if (state === "messages") {
        await expect(
          panel.getByText("You have two tasks due today and one habit left."),
        ).toBeVisible();
      } else if (state === "money") {
        await expect(panel.locator('[data-testid^="proposal-card-"]')).toHaveCount(1);
        await expect(panel.getByText("Money", { exact: true })).toBeVisible();
      } else {
        const mic = panel.getByTestId("agent-mic-button");
        await expect(mic).toBeVisible();
        await mic.click();
        await expect(panel.getByText("Listening…")).toBeVisible();
      }
      await page.waitForTimeout(350);
      await injectAxe(page);
      const findings = await collectAxeFindings(page);
      expect(findings, `${theme} theme, ${state} state`).toEqual([]);
      await panel.getByRole("button", { name: "Close assistant" }).click();
      await expect(panel).toBeHidden();
    }
  }
});
