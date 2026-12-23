import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { resetAgentState, withE2eDb } from "./helpers";

const E2E_SECRET = "e2e-session-secret-please-change-0123456789abcdef";
const PORT = process.env.E2E_PORT ?? "4710";
const BASE_URL = `http://127.0.0.1:${PORT}`;
const FIXTURE_DIR = path.resolve(process.cwd(), "e2e/fixtures/voice");
const AUTH_FILE = path.resolve(process.cwd(), "e2e/.auth/user.json");
const PROFILE_DIR = path.resolve(process.cwd(), "data/stt-cache/profile");
const MODEL_HOST = "https://huggingface.co";

const MODEL_REPO_FILES = [
  "config.json",
  "tokenizer_config.json",
  "preprocessor_config.json",
  "generation_config.json",
  "tokenizer.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
];
const TINY_REPO = "onnx-community/whisper-tiny";
const TINY_MIRROR_CACHE = path.resolve(process.cwd(), "data/stt-model-mirror");

function isAllowedModelHost(hostname: string): boolean {
  return (
    hostname === "huggingface.co" ||
    hostname.endsWith(".huggingface.co") ||
    hostname.endsWith(".hf.co")
  );
}

const MODEL_REPO = "onnx-community/whisper-base";

let hostReachable = false;
let hostProbeReason = "";

test.beforeAll(async () => {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const response = await fetch(`${MODEL_HOST}/${MODEL_REPO}/resolve/main/config.json`, {
      method: "HEAD",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (response.ok) {
      hostReachable = true;
    } else {
      hostProbeReason = `Model host returned HTTP ${response.status}`;
    }
  } catch (error) {
    hostProbeReason = error instanceof Error ? error.message : "Model host is unreachable";
  }
});

test.describe.configure({ mode: "serial" });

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
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

function upsertSetting(sqlite: import("better-sqlite3").Database, key: string, value: string) {
  sqlite
    .prepare(
      "insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value, updated_at = unixepoch() * 1000",
    )
    .run(key, value);
}

function seedModelSettings(baseUrl: string | null = null) {
  const apiKey = "sk-e2e-voice-key-1234";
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

function seedVoiceSettings(input: {
  engine?: "on-device" | "browser" | "off";
  model?: string;
  language?: "auto" | "en" | "hi";
  autoSend?: boolean;
}) {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from settings where key like 'voice.%'").run();
    upsertSetting(sqlite, "voice.engine", input.engine ?? "on-device");
    upsertSetting(sqlite, "voice.model", input.model ?? "whisper-base");
    upsertSetting(sqlite, "voice.language", input.language ?? "auto");
    upsertSetting(sqlite, "voice.auto_send", input.autoSend ? "true" : "false");
  });
}

function prepareVoiceTest(input: {
  baseUrl?: string | null;
  engine?: "on-device" | "browser" | "off";
  model?: string;
  language?: "auto" | "en" | "hi";
  autoSend?: boolean;
}) {
  resetAgentState();
  seedModelSettings(input.baseUrl ?? null);
  seedVoiceSettings(input);
}

type LaunchOptions = {
  fixturePath: string;
  viewport?: { width: number; height: number };
  allowMic?: boolean;
  extraArgs?: string[];
  initScript?: string;
  skipFakeAudio?: boolean;
};

async function ensureTinyModelFiles(): Promise<string> {
  const repoDir = path.join(TINY_MIRROR_CACHE, TINY_REPO, "resolve", "main");
  fs.mkdirSync(repoDir, { recursive: true });
  await Promise.all(
    MODEL_REPO_FILES.map(async (file) => {
      const target = path.join(repoDir, file);
      if (fs.existsSync(target) && fs.statSync(target).size > 0) return;
      const url = `${MODEL_HOST}/${TINY_REPO}/resolve/main/${file}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not download ${url}: HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }),
  );
  return repoDir;
}

function authCookies(): Parameters<BrowserContext["addCookies"]>[0] {
  const state = JSON.parse(fs.readFileSync(AUTH_FILE, "utf8")) as unknown as {
    cookies: Parameters<BrowserContext["addCookies"]>[0];
  };
  return state.cookies;
}

async function launchVoiceContext(options: LaunchOptions): Promise<BrowserContext> {
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const args = ["--use-fake-device-for-media-stream"];
  if (!options.skipFakeAudio) {
    args.push(`--use-file-for-fake-audio-capture=${options.fixturePath}%noloop`);
  }
  if (options.allowMic !== false) args.push("--use-fake-ui-for-media-stream");
  if (options.extraArgs) args.push(...options.extraArgs);
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: "chrome",
    headless: true,
    viewport: options.viewport ?? { width: 1280, height: 900 },
    args,
  });
  await context.addCookies(authCookies());
  if (options.initScript) await context.addInitScript({ content: options.initScript });
  return context;
}

async function openAssistantPanel(page: Page): Promise<ReturnType<Page["getByTestId"]>> {
  await page.goto(`${BASE_URL}/dashboard`);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Ask Planvell" }).click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("agent-input")).toBeVisible();
  return panel;
}

async function clearVoiceCache(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const names = await caches.keys();
    await Promise.all(names.map((name) => caches.delete(name)));
  });
}

function waitForTranscriptInput(
  page: Page,
  panel: ReturnType<Page["getByTestId"]>,
  patterns: RegExp[],
  timeout = 60_000,
) {
  test.setTimeout(Math.max(120_000, timeout + 60_000));
  return expect
    .poll(
      async () => {
        const value = await panel.getByTestId("agent-input").inputValue();
        return patterns.every((pattern) => pattern.test(value));
      },
      { timeout, intervals: [200, 300, 500, 1000] },
    )
    .toBe(true);
}

function fixturePath(name: string): string {
  return path.join(FIXTURE_DIR, name);
}

function readPcmWav(filePath: string): { sampleRate: number; pcm: Buffer } {
  const buffer = fs.readFileSync(filePath);
  const dataIndex = buffer.indexOf(Buffer.from("data"));
  if (dataIndex < 0) throw new Error(`Missing data chunk: ${filePath}`);
  const sampleRate = buffer.readUInt32LE(24);
  const pcm = buffer.subarray(dataIndex + 8);
  return { sampleRate, pcm };
}

function writePcmWav(filePath: string, pcm: Buffer, sampleRate = 16_000): void {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(filePath, Buffer.concat([header, pcm]));
}

function buildLongFixture(): string {
  const first = readPcmWav(fixturePath("task-dentist.wav")).pcm;
  const second = readPcmWav(fixturePath("expense-lunch.wav")).pcm;
  const silence = Buffer.alloc(16_000 * 2); // 1 second
  const parts: Buffer[] = [];
  let seconds = 0;
  while (seconds < 20) {
    parts.push(first, silence, second, silence);
    seconds += 2.49 + 1 + 2.96 + 1;
  }
  parts.push(silence);
  const out = path.join(os.tmpdir(), `planvell-voice-long-${process.pid}-${Date.now()}.wav`);
  writePcmWav(out, Buffer.concat(parts));
  return out;
}

test("consent card, real model download and on-device transcription", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(300_000);
  prepareVoiceTest({});
  const context = await launchVoiceContext({ fixturePath: fixturePath("task-dentist.wav") });
  const requests: Array<{ url: string; method: string }> = [];
  context.on("request", (request) => {
    requests.push({ url: request.url(), method: request.method() });
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const loginResponse = await page.request.get(`${BASE_URL}/login`);
    const csp = loginResponse.headers()["content-security-policy"] ?? "";
    expect(csp).toContain("https://huggingface.co");
    expect(csp).toContain("https://*.huggingface.co");
    expect(csp).toContain("https://*.hf.co");
    expect(csp).not.toContain("jsdelivr");
    await openAssistantPanel(page);
    await clearVoiceCache(page);
    const panel = page.getByTestId("agent-panel");
    const input = panel.getByTestId("agent-input");
    const mic = panel.getByTestId("agent-mic-button");
    await expect(mic).toBeVisible();
    await expect(
      panel.getByText("Planvell can make mistakes. Check changes before you confirm."),
    ).toBeVisible();
    await expect(panel.getByText(/audio is not uploaded/i)).toHaveCount(0);
    expect(requests.filter((request) => request.url.includes("huggingface.co"))).toHaveLength(0);

    await mic.click();
    const consent = panel.getByTestId("voice-consent-card");
    await expect(consent).toBeVisible();
    await expect(consent).toContainText("Download the speech model once (about 75 MB)?");
    await expect(consent).toContainText(
      "Voice runs on this device. Your audio is not uploaded; the speech model downloads once.",
    );
    await expect(consent.getByRole("button", { name: "Download" })).toBeVisible();
    await expect(consent.getByRole("button", { name: "Not now" })).toBeVisible();
    await consent.getByRole("button", { name: "Not now" }).click();
    await expect(consent).toBeHidden();
    await page.waitForTimeout(400);
    expect(requests.some((request) => request.url.includes("huggingface.co"))).toBe(false);

    await mic.click();
    await expect(consent).toBeVisible();
    await consent.getByRole("button", { name: "Download" }).click();
    await expect(panel.getByTestId("voice-progress")).toBeVisible({ timeout: 20_000 });
    await expect(panel.getByRole("progressbar", { name: "Downloading voice model" })).toHaveAttribute(
      "aria-valuenow",
      /\d+/,
    );
    await expect(panel.getByText("Listening…")).toBeVisible({ timeout: 120_000 });
    await expect(panel.getByTestId("voice-level-meter")).toBeVisible();
    await expect(mic).toHaveAttribute("aria-pressed", "true");
    await expect(mic.locator("svg.lucide-square")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Stop", exact: true })).toBeVisible();

    await waitForTranscriptInput(page, panel, [/dentist/i, /tomorrow/i], 60_000);
    const text = await input.inputValue();
    expect(text.toLowerCase()).toContain("dentist");
    await expect(panel.getByText("Listening…")).toBeHidden();
    expect(requests.some((request) => request.url.includes("/api/v1/actions"))).toBe(false);

    const externalHosts = new Set(
      requests
        .map((request) => new URL(request.url))
        .filter((url) => url.origin !== BASE_URL)
        .map((url) => url.hostname),
    );
    for (const host of externalHosts) {
      expect(isAllowedModelHost(host), `Unexpected external host: ${host}`).toBe(true);
      expect(host).not.toContain("jsdelivr");
    }
    expect(requests.some((request) => request.url.includes("jsdelivr"))).toBe(false);
    for (const request of requests) {
      const url = new URL(request.url);
      expect(url.pathname, `Unexpected third-party runtime asset: ${url.href}`).not.toContain(
        "jsdelivr",
      );
      if (url.origin !== BASE_URL) {
        expect(request.method, `Unexpected ${request.method} to ${url.href}`).toBe("GET");
      }
    }
    console.log("VOICE_EXTERNAL_HOSTS", [...externalHosts].sort().join(","));
    console.log("VOICE_ORT_ASSETS", [
      ...new Set(
        requests
          .map((request) => request.url)
          .filter((url) => url.includes("/vendor/ort/"))
          .map((url) => new URL(url).pathname),
      ),
    ].join(","));
    await expect(panel.getByText("Transcribing…")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Send message" })).toBeEnabled();
  } finally {
    await context.close();
  }
});

test("a cached model transcribes again with only the app origin reachable", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(180_000);
  prepareVoiceTest({ engine: "on-device", model: "whisper-base", language: "auto" });
  const context = await launchVoiceContext({ fixturePath: fixturePath("short-yes.wav") });
  const externalRequests: string[] = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === BASE_URL) return route.continue();
    externalRequests.push(url.href);
    return route.abort();
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    await expect(panel.getByTestId("voice-consent-card")).toHaveCount(0);
    await panel.getByTestId("agent-mic-button").click();
    await expect(panel.getByText("Listening…")).toBeVisible({ timeout: 60_000 });
    await waitForTranscriptInput(page, panel, [/yes/i], 60_000);
    expect(externalRequests).toEqual([]);
  } finally {
    await context.close();
  }
});

const ENGLISH_FIXTURES: Array<{
  name: string;
  keywords: RegExp[];
  prefill?: string;
}> = [
  { name: "expense-lunch.wav", keywords: [/(450|four hundred|fifty)/i, /(rupees|rs)/i, /spent/i] },
  { name: "gym-forty-minutes.wav", keywords: [/gym/i, /(minutes|minute)/i] },
  { name: "habit-water.wav", keywords: [/water/i, /habit/i], prefill: "todo: " },
  { name: "hinglish-dentist.wav", keywords: [/(dentist|go|next)/i] },
  { name: "hinglish-lunch.wav", keywords: [/(450|four hundred|fifty)/i, /(rupees|rs|bay|lunge|launch|lunch|pay|curds|kharch)/i] },
  { name: "short-yes.wav", keywords: [/yes/i] },
];

for (const fixture of ENGLISH_FIXTURES) {
  test(`transcribes ${fixture.name} on-device`, async () => {
    test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
    test.setTimeout(180_000);
    prepareVoiceTest({ language: "auto" });
    const context = await launchVoiceContext({ fixturePath: fixturePath(fixture.name) });
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      const panel = await openAssistantPanel(page);
      if (fixture.prefill) {
        await panel.getByTestId("agent-input").fill(fixture.prefill);
      }
      await panel.getByTestId("agent-mic-button").click();
      await waitForTranscriptInput(page, panel, fixture.keywords, 90_000);
      if (fixture.prefill) {
        await expect(panel.getByTestId("agent-input")).toHaveValue(/^todo: /);
      }
      await expect(panel.getByTestId("agent-input")).not.toHaveValue("");
    } finally {
      await context.close();
    }
  });
}

test("transcribes a 20 second recording and stops on its own", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(240_000);
  prepareVoiceTest({ language: "auto" });
  const longFixture = buildLongFixture();
  const context = await launchVoiceContext({ fixturePath: longFixture });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    const started = Date.now();
    await panel.getByTestId("agent-mic-button").click();
    await expect(panel.getByText("Listening…")).toBeVisible({ timeout: 30_000 });
    await expect(panel.getByTestId("voice-transcribing")).toBeVisible({ timeout: 45_000 });
    await waitForTranscriptInput(page, panel, [/dentist/i, /(450|rupees|lunch)/i], 120_000);
    expect(Date.now() - started).toBeLessThan(90_000);
    await expect(panel.getByText("Listening…")).toBeHidden();
  } finally {
    await context.close();
    fs.rmSync(longFixture, { force: true });
  }
});

test("permission denied shows a plain message and a browser fallback", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(180_000);
  prepareVoiceTest({ engine: "on-device" });
  const context = await launchVoiceContext({
    fixturePath: fixturePath("short-yes.wav"),
    allowMic: false,
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    const client = await context.newCDPSession(page);
    await client.send("Browser.setPermission", {
      permission: { name: "microphone" },
      setting: "denied",
      origin: BASE_URL,
    });
    await panel.getByTestId("agent-mic-button").click();
    const error = panel.getByTestId("voice-error");
    await expect(error).toBeVisible({ timeout: 90_000 });
    await expect(error).toContainText(
      "Microphone access is blocked. Allow it in your browser settings and try again.",
    );
    await expect(error.getByRole("button", { name: "Use browser speech service" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("Voice Off hides the mic button", async () => {
  prepareVoiceTest({ engine: "off" });
  const context = await launchVoiceContext({
    fixturePath: fixturePath("short-yes.wav"),
    skipFakeAudio: true,
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    await expect(panel.getByTestId("agent-mic-button")).toHaveCount(0);
    await expect(panel.getByText(/audio is not uploaded/i)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("browser speech service option still works with a SpeechRecognition stub", async () => {
  prepareVoiceTest({ engine: "browser" });
  const context = await launchVoiceContext({
    fixturePath: fixturePath("short-yes.wav"),
    skipFakeAudio: true,
    initScript: `
      const scope = window;
      scope.__fakeSpeech = { instances: [] };
      class FakeSpeechRecognition {
        continuous = false;
        interimResults = false;
        lang = "";
        maxAlternatives = 1;
        onresult = null;
        onerror = null;
        onend = null;
        start() {
          scope.__fakeSpeech.instances.push(this);
        }
        stop() { this.onend && this.onend(); }
        abort() { this.onend && this.onend(); }
      }
      Object.defineProperty(window, "SpeechRecognition", { value: FakeSpeechRecognition, configurable: true });
      Object.defineProperty(window, "webkitSpeechRecognition", { value: FakeSpeechRecognition, configurable: true });
    `,
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    const mic = panel.getByTestId("agent-mic-button");
    await expect(mic).toBeVisible();
    await mic.click();
    await expect(panel.getByText("Listening…")).toBeVisible();
    await panel.evaluate(() => {
      const scope = window as unknown as {
        __fakeSpeech: {
          instances: Array<{ onresult: ((event: unknown) => void) | null }>;
        };
      };
      const instance = scope.__fakeSpeech.instances[scope.__fakeSpeech.instances.length - 1];
      const result = Object.assign([{ transcript: "buy milk" }], { isFinal: true });
      instance.onresult?.({ resultIndex: 0, results: [result] });
    });
    await expect(panel.getByTestId("agent-input")).toHaveValue("buy milk");
    await mic.focus();
    await expect(panel.getByRole("tooltip")).toContainText(
      "Your browser's speech service may send audio to its provider (Chrome uses Google).",
    );
    await expect(panel.getByText("All set.")).toHaveCount(0);
    // Escape cancels an active voice session without closing the panel.
    await page.keyboard.press("Escape");
    await expect(panel.getByText("Listening…")).toBeHidden();
    await expect(panel).toBeVisible();
    await expect(mic).toHaveAttribute("aria-pressed", "false");
  } finally {
    await context.close();
  }
});

function startFakeModelServer(): Promise<{ url: string; close: () => Promise<void> }> {
  let calls = 0;
  const server = http.createServer((req, res) => {
    let bodyRaw = "";
    req.on("data", (chunk: Buffer) => {
      bodyRaw += chunk.toString("utf8");
    });
    req.on("end", () => {
      calls += 1;
      const completion = (content: string | null, toolCalls?: Array<{ name: string; args: Record<string, unknown> }>) => {
        const message: Record<string, unknown> = { role: "assistant", content };
        if (toolCalls && toolCalls.length > 0) {
          message.tool_calls = toolCalls.map((call, index) => ({
            id: `call_${calls}_${index}`,
            type: "function",
            function: { name: call.name, arguments: JSON.stringify(call.args) },
          }));
        }
        return {
          id: `cmpl_${calls}`,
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
      };
      let body: {
        messages?: Array<{ role: string; content?: string | null }>;
        tools?: unknown[];
      } = {};
      try {
        body = JSON.parse(bodyRaw || "{}") as typeof body;
      } catch {
        body = {};
      }
      let reply: Record<string, unknown>;
      if (!body.tools || body.tools.length === 0) {
        reply = completion("OK");
      } else {
        const messages = body.messages ?? [];
        const last = messages[messages.length - 1];
        if (last?.role === "tool") {
          reply = completion("I drafted the task. Confirm it to add it.");
        } else {
          reply = completion(null, [
            { name: "add_task", args: { title: "Call the dentist", dueDate: "tomorrow" } },
          ]);
        }
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
}

test("auto-send sends the transcript and proposals still wait for confirmation", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(180_000);
  const server = await startFakeModelServer();
  prepareVoiceTest({ engine: "on-device", language: "auto", autoSend: true, baseUrl: `${server.url}/v1` });
  const context = await launchVoiceContext({ fixturePath: fixturePath("task-dentist.wav") });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    await panel.getByTestId("agent-mic-button").click();
    const card = panel.locator('[data-testid^="proposal-card-"]').first();
    await expect(card).toBeVisible({ timeout: 90_000 });
    await expect(card).toContainText("Call the dentist");
    await expect(card.getByRole("button", { name: /^Confirm/ })).toBeVisible();
    await expect(panel.getByTestId("agent-input")).toHaveValue("");
    const pending = withE2eDb((sqlite) =>
      sqlite
        .prepare("select count(*) as count from agent_actions where status = 'proposed' and tool = 'add_task'")
        .get() as { count: number },
    );
    expect(pending.count).toBe(1);
    await card.getByRole("button", { name: /^Confirm/ }).click();
    await expect(card).toContainText("Applied.");
    const applied = await expect
      .poll(
        () =>
          withE2eDb((sqlite) => {
            const row = sqlite
              .prepare("select count(*) as count from tasks where title like ?")
              .get("Call the dentist%") as { count: number };
            return row.count;
          }),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0);
    void applied;
  } finally {
    await context.close();
    await server.close();
  }
});

test("390 px viewport run transcribes on-device", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(180_000);
  prepareVoiceTest({ engine: "on-device", language: "en" });
  const context = await launchVoiceContext({
    fixturePath: fixturePath("habit-water.wav"),
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    await panel.getByTestId("agent-mic-button").click();
    await waitForTranscriptInput(page, panel, [/water/i, /habit/i], 90_000);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(fits).toBe(true);
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(390);
  } finally {
    await context.close();
  }
});

test("Settings -> Voice persists settings and removes the downloaded model", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(120_000);
  prepareVoiceTest({ engine: "on-device" });
  const context = await launchVoiceContext({
    fixturePath: fixturePath("short-yes.wav"),
    skipFakeAudio: true,
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    await panel.getByTestId("agent-mic-button").click();
    const consent = panel.getByTestId("voice-consent-card");
    if (await consent.isVisible().catch(() => false)) {
      await consent.getByRole("button", { name: "Download" }).click();
    }
    await expect(panel.getByText("Listening…")).toBeVisible({ timeout: 120_000 });
    await panel.getByTestId("agent-mic-button").click();
    await page.goto(`${BASE_URL}/settings/agent`);
    await expect(page.getByRole("heading", { name: "Voice", level: 2 })).toBeVisible();
    const engine = page.getByLabel("Voice engine");
    await expect(engine).toHaveValue("on-device");
    await expect(page.getByTestId("agent-voice-size")).toContainText("75.97 MiB");
    await expect(page.getByTestId("agent-voice-status")).toContainText("Downloaded on this device");
    await page.getByLabel("Spoken language").selectOption("en");
    await expect
      .poll(() =>
        withE2eDb((sqlite) => {
          const row = sqlite.prepare("select value from settings where key = 'voice.language'").get() as
            | { value: string }
            | undefined;
          return row?.value;
        }),
      )
      .toBe("en");
    await page.getByRole("switch", { name: "Send when I stop talking" }).click();
    await expect
      .poll(() =>
        withE2eDb((sqlite) => {
          const row = sqlite.prepare("select value from settings where key = 'voice.auto_send'").get() as
            | { value: string }
            | undefined;
          return row?.value;
        }),
      )
      .toBe("true");
    await page.getByRole("button", { name: "Remove downloaded voice model" }).click();
    await expect(page.getByTestId("agent-voice-status")).toContainText("Removed from this device");
    const remaining = await page.evaluate(async () => {
      const names = await caches.keys();
      return names.includes("transformers-cache");
    });
    expect(remaining).toBe(false);
  } finally {
    await context.close();
  }
});

test("self-hosted model mirror on the app origin works with the tiny model", async () => {
  test.skip(!hostReachable, `Model host unreachable: ${hostProbeReason}`);
  test.setTimeout(300_000);
  prepareVoiceTest({ engine: "on-device", model: "whisper-tiny", language: "auto" });
  await ensureTinyModelFiles();
  const context = await launchVoiceContext({
    fixturePath: fixturePath("task-dentist.wav"),
    initScript: 'window.__PLANVELL_STT_MODEL_HOST__ = "/models/";',
  });
  await context.route(`${BASE_URL}/models/**`, async (route) => {
    const url = new URL(route.request().url());
    const prefix = "/models/";
    const relative = decodeURIComponent(url.pathname.slice(prefix.length));
    if (!relative || relative.includes("..")) {
      await route.fulfill({ status: 404, body: "Not found" });
      return;
    }
    const filePath = path.join(TINY_MIRROR_CACHE, relative);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      await route.fulfill({ status: 404, body: "Not found" });
      return;
    }
    const body = fs.readFileSync(filePath);
    const contentType = relative.endsWith(".json")
      ? "application/json"
      : "application/octet-stream";
    await route.fulfill({
      status: 200,
      body,
      headers: { "Content-Type": contentType, "Content-Length": String(body.length) },
    });
  });
  const requests: Array<{ url: string; method: string }> = [];
  context.on("request", (request) => {
    requests.push({ url: request.url(), method: request.method() });
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const panel = await openAssistantPanel(page);
    await clearVoiceCache(page);
    await panel.getByTestId("agent-mic-button").click();
    const consent = panel.getByTestId("voice-consent-card");
    await expect(consent).toBeVisible();
    await consent.getByRole("button", { name: "Download" }).click();
    await expect(panel.getByTestId("voice-progress")).toBeVisible({ timeout: 20_000 });
    await expect(panel.getByText("Listening…")).toBeVisible({ timeout: 120_000 });
    await waitForTranscriptInput(page, panel, [/dentist/i, /tomorrow/i], 60_000);
    const modelRequests = requests.filter((request) =>
      request.url.startsWith(`${BASE_URL}/models/${TINY_REPO}/resolve/main/`),
    );
    expect(modelRequests.length).toBeGreaterThan(0);
    expect(
      requests.some((request) =>
        request.url.includes("/models/onnx-community/whisper-tiny/resolve/main/onnx/encoder_model_quantized.onnx"),
      ),
    ).toBe(true);
    for (const request of requests) {
      const url = new URL(request.url);
      expect(url.origin, `Unexpected request during local mirror run: ${url.href}`).toBe(BASE_URL);
    }
    expect(requests.some((request) => request.url.includes("jsdelivr"))).toBe(false);
    console.log("VOICE_MIRROR_REQUESTS", modelRequests.slice(0, 3).map((request) => request.url).join(","));
  } finally {
    await context.close();
  }
});
