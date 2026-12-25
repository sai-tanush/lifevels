import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { chromium, expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { LIVE_DATABASE_PATH, LIVE_SESSION_SECRET } from "./env";

const PORT = process.env.E2E_LIVE_PORT ?? "4772";
const BASE_URL = `http://127.0.0.1:${PORT}`;
const FIXTURE_DIR = path.resolve(process.cwd(), "e2e/fixtures/voice");
const PROFILE_DIR = path.resolve(process.cwd(), "data/stt-live-cache/profile");
const AUTH_FILE = path.resolve(process.cwd(), "e2e-live/.auth/user.json");
const DB_PATH = path.resolve(process.cwd(), LIVE_DATABASE_PATH);
const OLLAMA_ROOT = (process.env.AGENT_JOURNEY_BASE_URL ?? "http://localhost:11434").replace(
  /\/v1\/?$/,
  "",
);
const OLLAMA_BASE_URL = `${OLLAMA_ROOT}/v1`;
const OLLAMA_MODEL = process.env.AGENT_JOURNEY_MODEL ?? "qwen2.5:7b-instruct";
const MODEL_HOST = "https://huggingface.co";
const MODEL_REPO = "onnx-community/whisper-base";

let skipReason = "";

async function probeOllama(): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    const response = await fetch(`${OLLAMA_ROOT}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return `Ollama responded with HTTP ${response.status} at ${OLLAMA_ROOT}`;
    const body = (await response.json()) as { models?: Array<{ name?: string; model?: string }> };
    const names = (body.models ?? []).flatMap((model) => [model.name, model.model]).filter(Boolean);
    if (!names.some((name) => name === OLLAMA_MODEL || name?.startsWith(`${OLLAMA_MODEL}:`))) {
      return `Ollama model "${OLLAMA_MODEL}" is not installed. Run: ollama pull ${OLLAMA_MODEL}`;
    }
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return `Ollama is not reachable at ${OLLAMA_ROOT} (${message}). Start Ollama to run the live journey.`;
  }
}

async function probeModelHost(): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const response = await fetch(`${MODEL_HOST}/${MODEL_REPO}/resolve/main/config.json`, {
      method: "HEAD",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return `Whisper model host returned HTTP ${response.status}`;
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unreachable";
    return `Whisper model host ${MODEL_HOST} is unreachable (${message}); the on-device model needs a one-time download.`;
  }
}

test.beforeAll(async () => {
  const ollama = await probeOllama();
  const host = await probeModelHost();
  skipReason = ollama ?? host ?? "";
  if (skipReason) console.log(`JOURNEY_SKIP ${skipReason}`);
});

function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function withLiveDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function encryptAgentKey(plaintext: string, secret = LIVE_SESSION_SECRET): string {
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
  sqlite: Database.Database,
  key: string,
  value: string,
): void {
  sqlite
    .prepare(
      "insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value, updated_at = unixepoch() * 1000",
    )
    .run(key, value);
}

const ACCOUNT_SAVINGS = "HDFC Savings";
const ACCOUNT_CARD = "ICICI Credit Card";

function resetJourneyData(): void {
  withLiveDb((sqlite) => {
    sqlite.exec(`
      delete from agent_actions;
      delete from agent_messages;
      delete from agent_usage;
      delete from tracker_logs;
      delete from transactions;
      delete from tasks;
      delete from alert_inbox;
      delete from settings where key like 'agent.%';
      delete from settings where key like 'voice.%';
      delete from fin_accounts;
      delete from trackers where name = 'Gym';
    `);
    const apiKey = "ollama-local";
    upsertSetting(sqlite, "agent.provider", "openai_compatible");
    upsertSetting(sqlite, "agent.model", OLLAMA_MODEL);
    upsertSetting(sqlite, "agent.base_url", OLLAMA_BASE_URL);
    upsertSetting(sqlite, "agent.daily_cap", "50");
    upsertSetting(sqlite, "agent.enabled", "true");
    upsertSetting(sqlite, "agent.key_enc", encryptAgentKey(apiKey));
    upsertSetting(sqlite, "agent.key_last4", apiKey.slice(-4));
    upsertSetting(sqlite, "voice.engine", "on-device");
    upsertSetting(sqlite, "voice.model", "whisper-base");
    upsertSetting(sqlite, "voice.language", "en");
    upsertSetting(sqlite, "voice.auto_send", "false");

    const today = todayISO();
    for (const [index, account] of [
      { name: ACCOUNT_SAVINGS, type: "savings" },
      { name: ACCOUNT_CARD, type: "credit_card" },
    ].entries()) {
      sqlite
        .prepare(
          `insert into fin_accounts
            (id, name, type, opening_balance_paise, opening_date, color, sort_order)
           values (?, ?, ?, 100000, ?, 'gray', ?)`,
        )
        .run(crypto.randomUUID(), account.name, account.type, today, index + 1);
    }
    const maxSort = sqlite
      .prepare("select coalesce(max(sort_order), 0) as value from trackers")
      .get() as { value: number };
    sqlite
      .prepare(
        `insert into trackers
          (id, name, kind, unit, target_value, target_period, active, sort_order)
         values (?, 'Gym', 'duration', 'min', 240, 'week', 1, ?)`,
      )
      .run(crypto.randomUUID(), maxSort.value + 1);
  });
}

type LaunchOptions = {
  fixturePath: string;
  viewport?: { width: number; height: number };
};

function authCookies(): Parameters<BrowserContext["addCookies"]>[0] {
  const state = JSON.parse(fs.readFileSync(AUTH_FILE, "utf8")) as unknown as {
    cookies: Parameters<BrowserContext["addCookies"]>[0];
  };
  return state.cookies;
}

async function launchVoiceContext(options: LaunchOptions): Promise<BrowserContext> {
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: "chrome",
    headless: true,
    viewport: options.viewport ?? { width: 1280, height: 900 },
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${options.fixturePath}%noloop`,
    ],
  });
  await context.addCookies(authCookies());
  return context;
}

async function openAssistantPanel(page: Page): Promise<Locator> {
  await page.goto(`${BASE_URL}/dashboard`);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Ask Lifevels" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("agent-input")).toBeVisible();
  return panel;
}

async function waitForTurnEnd(panel: Locator): Promise<void> {
  await expect(panel.getByTestId("agent-stop-button")).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByTestId("agent-stop-button")).toHaveCount(0, { timeout: 120_000 });
}

type CardSummary = {
  testId: string;
  title: string;
  text: string;
  status: string;
};

async function readCards(panel: Locator): Promise<CardSummary[]> {
  const cards = panel.locator('[data-testid^="proposal-card-"]');
  const count = await cards.count();
  const summaries: CardSummary[] = [];
  for (let index = 0; index < count; index += 1) {
    const card = cards.nth(index);
    const title = (await card.locator("p").first().innerText()).trim();
    const text = (await card.innerText()).replace(/\s+/g, " ").trim();
    summaries.push({
      testId: (await card.getAttribute("data-testid")) ?? `card-${index}`,
      title,
      text,
      status: (await card.getAttribute("data-status")) ?? "",
    });
  }
  return summaries;
}

type AskSummary = { question: string; options: string[] };

async function readActiveAsks(panel: Locator): Promise<AskSummary[]> {
  const groups = panel.locator('[data-testid="ask-group"][data-active="true"]');
  const count = await groups.count();
  const asks: AskSummary[] = [];
  for (let index = 0; index < count; index += 1) {
    const group = groups.nth(index);
    const question = (await group.locator("p").first().innerText()).trim();
    const options = (
      await group.locator('[data-testid="ask-chip"]:not([disabled])').allInnerTexts()
    )
      .map((text) => text.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    asks.push({ question, options });
  }
  return asks;
}

async function chooseChipAndWait(
  panel: Locator,
  preferredChips: string[],
  record: JourneyRecord,
): Promise<void> {
  const groups = panel.locator('[data-testid="ask-group"][data-active="true"]');
  await expect(groups.first()).toBeVisible();
  const group = groups.first();
  const buttons = group.locator('[data-testid="ask-chip"]:not([disabled])');
  const labels = (await buttons.allInnerTexts())
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (labels.length === 0) {
    throw new Error("The agent asked a question without option chips.");
  }
  let chosen = labels[0];
  for (const preferred of preferredChips) {
    const match = labels.find((label) => label.toLowerCase() === preferred.toLowerCase());
    if (match) {
      chosen = match;
      break;
    }
  }
  record.selectedChips.push(chosen);
  await group.getByRole("button", { name: chosen, exact: true }).click();
  await waitForTurnEnd(panel);
}

async function readAssistantText(panel: Locator): Promise<string> {
  const text = await panel
    .getByRole("log")
    .innerText()
    .catch(() => "");
  return text.replace(/\s+/g, " ").trim().slice(-400);
}

type JourneyRecord = {
  fixture: string;
  phrase: string;
  heard: string;
  asks: AskSummary[];
  selectedChips: string[];
  proposals: CardSummary[];
  result: "pass" | "fail";
  error?: string;
  transcriptSeconds: number;
  totalSeconds: number;
};

type MoneyExpectation = {
  amountPaise: number;
  account?: string;
  allowAccounts?: string[];
};

type JourneyFixture = {
  id: string;
  file: string;
  phrase: string;
  transcriptPatterns: RegExp[];
  expectedTitles: string[];
  preferredChips: string[];
  money?: MoneyExpectation;
  verify: (input: {
    today: string;
    selectedChips: string[];
  }) => { auditTools: string[]; undo?: boolean };
};

function defineFixtures(): JourneyFixture[] {
  return [
    {
      id: "lunch-task-dentist",
      file: "journey-lunch-task.wav",
      phrase: "spent four hundred and fifty rupees on lunch and add a task to call the dentist tomorrow",
      transcriptPatterns: [/450|four hundred|fifty/i, /lunch|launch/i, /dentist/i],
      expectedTitles: ["Add task:", "Add expense: ₹450.00"],
      preferredChips: [ACCOUNT_SAVINGS, ACCOUNT_CARD],
      money: {
        amountPaise: 45000,
        allowAccounts: [ACCOUNT_SAVINGS, ACCOUNT_CARD],
      },
      verify: ({ today, selectedChips }) => {
        const tomorrow = addDays(today, 1);
        return withLiveDb((sqlite) => {
          const tasks = sqlite
            .prepare("select title, due_date, status from tasks order by created_at desc")
            .all() as Array<{ title: string; due_date: string | null; status: string }>;
          const dentist = tasks.find((task) => /dentist/i.test(task.title));
          expect(dentist, `expected a task about the dentist in ${JSON.stringify(tasks)}`).toBeTruthy();
          expect(dentist!.due_date, `task "${dentist!.title}" due date`).toBe(tomorrow);
          const transactions = sqlite
            .prepare("select amount_paise, account, date, type from transactions order by created_at desc")
            .all() as Array<{ amount_paise: number; account: string | null; date: string; type: string }>;
          const expense = transactions.find((row) => row.amount_paise === 45000);
          expect(expense, `expected a 45000 paise expense in ${JSON.stringify(transactions)}`).toBeTruthy();
          expect(expense!.type).toBe("expense");
          expect(expense!.date).toBe(today);
          const chosenAccount = selectedChips.find((chip) => [ACCOUNT_SAVINGS, ACCOUNT_CARD].includes(chip));
          if (chosenAccount) expect(expense!.account).toBe(chosenAccount);
          else expect([ACCOUNT_SAVINGS, ACCOUNT_CARD]).toContain(expense!.account);
          const audits = sqlite
            .prepare("select tool, status, applied_at from agent_actions order by created_at asc")
            .all() as Array<{ tool: string; status: string; applied_at: number | null }>;
          const applied = audits.filter((row) => row.status === "applied");
          expect(applied.map((row) => row.tool)).toEqual(
            expect.arrayContaining(["add_task", "add_expense"]),
          );
          for (const row of applied) expect(row.applied_at).not.toBeNull();
          return { auditTools: ["add_task", "add_expense"] };
        });
      },
    },
    {
      id: "netflix-credit-card",
      file: "journey-netflix.wav",
      phrase: "paid twelve hundred for netflix on my credit card",
      transcriptPatterns: [/1200|twelve hundred|hundred/i, /netflix/i, /card/i],
      expectedTitles: ["Add expense: ₹1,200.00"],
      preferredChips: [ACCOUNT_CARD, ACCOUNT_SAVINGS],
      money: {
        amountPaise: 120000,
        account: ACCOUNT_CARD,
        allowAccounts: [ACCOUNT_SAVINGS, ACCOUNT_CARD],
      },
      verify: ({ today }) => {
        return withLiveDb((sqlite) => {
          const transactions = sqlite
            .prepare("select amount_paise, account, date, type from transactions order by created_at desc")
            .all() as Array<{ amount_paise: number; account: string | null; date: string; type: string }>;
          const expense = transactions.find((row) => row.amount_paise === 120000);
          expect(expense, `expected a 120000 paise expense in ${JSON.stringify(transactions)}`).toBeTruthy();
          expect(expense!.type).toBe("expense");
          expect(expense!.date).toBe(today);
          expect(expense!.account, "credit card expense account").toBe(ACCOUNT_CARD);
          const audits = sqlite
            .prepare("select tool, status, applied_at from agent_actions order by created_at asc")
            .all() as Array<{ tool: string; status: string; applied_at: number | null }>;
          const applied = audits.filter((row) => row.status === "applied");
          expect(applied.map((row) => row.tool)).toEqual(expect.arrayContaining(["add_expense"]));
          return { auditTools: ["add_expense"], undo: true };
        });
      },
    },
    {
      id: "gym-forty-minutes",
      file: "journey-gym.wav",
      phrase: "I did gym for forty minutes",
      transcriptPatterns: [/gym/i, /forty|40/i, /minute/i],
      expectedTitles: ["Log habit: Gym"],
      preferredChips: ["Gym"],
      verify: ({ today }) => {
        return withLiveDb((sqlite) => {
          const logs = sqlite
            .prepare(
              `select l.value, l.date, t.name
                 from tracker_logs l join trackers t on t.id = l.tracker_id
                order by l.created_at desc`,
            )
            .all() as Array<{ value: number; date: string; name: string }>;
          const gym = logs.find((row) => /gym/i.test(row.name) && row.date === today);
          expect(gym, `expected a Gym log today in ${JSON.stringify(logs)}`).toBeTruthy();
          expect(Number(gym!.value)).toBe(40);
          const audits = sqlite
            .prepare("select tool, status, applied_at from agent_actions order by created_at asc")
            .all() as Array<{ tool: string; status: string; applied_at: number | null }>;
          const applied = audits.filter((row) => row.status === "applied");
          expect(applied.map((row) => row.tool)).toEqual(expect.arrayContaining(["log_habit"]));
          return { auditTools: ["log_habit"] };
        });
      },
    },
    {
      id: "dinner-ambiguous-account",
      file: "journey-dinner-ambiguous.wav",
      phrase: "spent three hundred on dinner",
      transcriptPatterns: [/300|three hundred/i, /dinner/i],
      expectedTitles: ["Add expense: ₹300.00"],
      preferredChips: [ACCOUNT_CARD, ACCOUNT_SAVINGS],
      money: {
        amountPaise: 30000,
        allowAccounts: [ACCOUNT_SAVINGS, ACCOUNT_CARD],
      },
      verify: ({ today, selectedChips }) => {
        return withLiveDb((sqlite) => {
          const transactions = sqlite
            .prepare("select amount_paise, account, date, type from transactions order by created_at desc")
            .all() as Array<{ amount_paise: number; account: string | null; date: string; type: string }>;
          const expense = transactions.find((row) => row.amount_paise === 30000);
          expect(expense, `expected a 30000 paise expense in ${JSON.stringify(transactions)}`).toBeTruthy();
          expect(expense!.type).toBe("expense");
          expect(expense!.date).toBe(today);
          const chosenAccount = selectedChips.find((chip) => [ACCOUNT_SAVINGS, ACCOUNT_CARD].includes(chip));
          if (chosenAccount) expect(expense!.account).toBe(chosenAccount);
          else expect([ACCOUNT_SAVINGS, ACCOUNT_CARD]).toContain(expense!.account);
          const audits = sqlite
            .prepare("select tool, status, applied_at from agent_actions order by created_at asc")
            .all() as Array<{ tool: string; status: string; applied_at: number | null }>;
          const applied = audits.filter((row) => row.status === "applied");
          expect(applied.map((row) => row.tool)).toEqual(expect.arrayContaining(["add_expense"]));
          return { auditTools: ["add_expense"] };
        });
      },
    },
  ];
}

const JOURNEY_FIXTURES = defineFixtures();

for (const fixture of JOURNEY_FIXTURES) {
  test(`live voice journey: ${fixture.id}`, async () => {
    test.skip(Boolean(skipReason), skipReason);
    test.setTimeout(240_000);
    const started = Date.now();
    const record: JourneyRecord = {
      fixture: fixture.id,
      phrase: fixture.phrase,
      heard: "",
      asks: [],
      selectedChips: [],
      proposals: [],
      result: "fail",
      transcriptSeconds: 0,
      totalSeconds: 0,
    };
    resetJourneyData();
    const context = await launchVoiceContext({
      fixturePath: path.join(FIXTURE_DIR, fixture.file),
    });
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      const panel = await openAssistantPanel(page);
      const mic = panel.getByTestId("agent-mic-button");
      await expect(mic).toBeVisible();
      await mic.click();

      const consent = panel.getByTestId("voice-consent-card");
      const consentVisible = await consent
        .waitFor({ state: "visible", timeout: 2_000 })
        .then(() => true)
        .catch(() => false);
      if (consentVisible) {
        await consent.getByRole("button", { name: "Download" }).click();
      }
      const transcriptInput = panel.getByTestId("agent-input");
      await expect
        .poll(
          async () => {
            const value = await transcriptInput.inputValue();
            const phase = await mic.getAttribute("data-voice-phase");
            return value.trim().length > 0 && phase === "idle";
          },
          { timeout: 90_000, intervals: [200, 300, 500, 1000] },
        )
        .toBe(true);
      record.heard = (await transcriptInput.inputValue()).trim();
      record.transcriptSeconds = Number(((Date.now() - started) / 1000).toFixed(1));
      for (const pattern of fixture.transcriptPatterns) {
        if (!pattern.test(record.heard)) {
          throw new Error(
            `Whisper heard "${record.heard}", which does not match ${pattern} for the phrase "${fixture.phrase}".`,
          );
        }
      }

      await panel.getByRole("button", { name: "Send message" }).click();
      await waitForTurnEnd(panel);

      for (let round = 0; round < 3; round += 1) {
        const asks = await readActiveAsks(panel);
        if (asks.length === 0) break;
        record.asks.push(...asks);
        await chooseChipAndWait(panel, fixture.preferredChips, record);
      }
      const remainingAsks = await readActiveAsks(panel);
      if (remainingAsks.length > 0) {
        record.asks.push(...remainingAsks);
        throw new Error(`The agent is still asking: ${JSON.stringify(remainingAsks)}`);
      }

      const cards = await readCards(panel);
      record.proposals = cards;
      if (cards.length === 0) {
        throw new Error(`No proposal cards appeared. Assistant said: ${await readAssistantText(panel)}`);
      }
      for (const expectedTitle of fixture.expectedTitles) {
        expect(
          cards.some((card) => card.title.includes(expectedTitle)),
          `missing proposal "${expectedTitle}" in ${JSON.stringify(cards.map((card) => card.title))}`,
        ).toBe(true);
      }
      if (fixture.money) {
        const moneyCard = cards.find((card) => card.title.startsWith("Add expense:"));
        expect(moneyCard, "missing expense proposal card").toBeTruthy();
        expect(moneyCard!.text).toContain(todayISO());
        const expectedFormatted = `₹${new Intl.NumberFormat("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(fixture.money.amountPaise / 100)}`;
        expect(moneyCard!.text).toContain(expectedFormatted);
        if (fixture.money.account) expect(moneyCard!.text).toContain(fixture.money.account);
        if (fixture.money.allowAccounts) {
          const hasAccount = fixture.money.allowAccounts.some((account) =>
            moneyCard!.text.includes(account),
          );
          expect(hasAccount, `card should name an account: ${moneyCard!.text}`).toBe(true);
        }
      }

      for (const card of cards) {
        const locator = panel.getByTestId(card.testId);
        if ((await locator.getAttribute("data-status")) === "proposed") {
          await locator.getByRole("button", { name: /^Confirm/ }).click();
          await expect(locator).toContainText("Applied.");
        }
      }

      const today = todayISO();
      const verified = fixture.verify({ today, selectedChips: record.selectedChips });
      if (verified.undo) {
        const moneyCard = cards.find((card) => card.title.startsWith("Add expense:"));
        expect(moneyCard, "missing expense card for Undo").toBeTruthy();
        const locator = panel.getByTestId(moneyCard!.testId);
        await locator.getByRole("button", { name: /^Undo/ }).click();
        await expect(locator).toContainText("Undone");
        withLiveDb((sqlite) => {
          const remaining = sqlite
            .prepare("select count(*) as count from transactions")
            .get() as { count: number };
          expect(remaining.count, "transaction should be removed after Undo").toBe(0);
          const audit = sqlite
            .prepare("select tool, status from agent_actions order by created_at desc limit 1")
            .get() as { tool: string; status: string } | undefined;
          expect(audit, "audit row should remain after Undo").toBeTruthy();
          expect(audit!.status).toBe("undone");
        });
      }
      record.result = "pass";
      record.totalSeconds = Number(((Date.now() - started) / 1000).toFixed(1));
    } catch (error) {
      record.result = "fail";
      record.error = error instanceof Error ? error.message : String(error);
      record.totalSeconds = Number(((Date.now() - started) / 1000).toFixed(1));
      throw error;
    } finally {
      console.log(
        `JOURNEY_RESULT ${JSON.stringify({
          ...record,
          heard: record.heard,
          error: record.error ?? null,
        })}`,
      );
      await context.close();
    }
  });
}
