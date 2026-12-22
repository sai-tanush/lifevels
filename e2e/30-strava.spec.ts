import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import Database from "better-sqlite3";
import { expect, test, type Browser } from "@playwright/test";

const LOGIN_SECRET = "strava-e2e-login-secret-0123456789";
const SESSION_SECRET = "strava-e2e-session-secret-0123456789abcdef";

type FakeActivity = {
  id: number;
  name: string;
  type: string;
  sport_type: string;
  start_date: string;
  start_date_local: string;
  elapsed_time: number;
  moving_time: number;
  distance: number;
  calories: number;
  average_heartrate: number;
};

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(url: string, child: ChildProcess, logs: () => string): Promise<void> {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) {
      throw new Error(`Strava test server exited early (${child.exitCode}): ${logs()}`);
    }
    try {
      const response = await fetch(`${url}/login`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Strava test server did not start in time: ${logs()}`);
}

function readBody(request: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    request.on("data", (chunk) => {
      body += String(chunk);
    });
    request.on("end", () => resolve(body));
  });
}

async function startFakeStrava(activity: FakeActivity): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    };

    if (request.method === "GET" && url.pathname === "/oauth/authorize") {
      const redirectUri = url.searchParams.get("redirect_uri");
      const state = url.searchParams.get("state") ?? "";
      if (!redirectUri) {
        send(400, { error: "missing redirect_uri" });
        return;
      }
      const target = new URL(redirectUri);
      target.searchParams.set("code", "strava-e2e-code");
      target.searchParams.set("state", state);
      target.searchParams.set("scope", "read,activity:read_all");
      response.writeHead(302, { Location: target.toString() });
      response.end();
      return;
    }

    if (request.method === "POST" && url.pathname === "/oauth/token") {
      const body = new URLSearchParams(await readBody(request));
      const grantType = body.get("grant_type");
      if (grantType === "authorization_code") {
        send(200, {
          token_type: "Bearer",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          expires_in: 3600,
          refresh_token: "strava-e2e-refresh",
          access_token: "strava-e2e-access",
          athlete: { id: 4242, firstname: "Test", lastname: "Athlete", username: "test_athlete" },
        });
        return;
      }
      if (grantType === "refresh_token") {
        send(200, {
          token_type: "Bearer",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          expires_in: 3600,
          refresh_token: "strava-e2e-refresh-2",
          access_token: "strava-e2e-access-2",
        });
        return;
      }
      send(400, { error: "unsupported_grant_type" });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/v3/athlete") {
      send(200, { id: 4242, firstname: "Test", lastname: "Athlete" });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/v3/athlete/activities") {
      const after = Number(url.searchParams.get("after") ?? "0");
      const startSeconds = Math.floor(Date.parse(activity.start_date) / 1000);
      send(200, startSeconds >= after ? [activity] : []);
      return;
    }

    if (request.method === "GET" && url.pathname === `/api/v3/activities/${activity.id}`) {
      send(200, activity);
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/v3/push_subscriptions") {
      send(200, []);
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/v3/push_subscriptions") {
      send(201, { id: 1 });
      return;
    }

    send(404, { error: "not found" });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

async function signIn(browser: Browser, baseUrl: string, usersDir: string) {
  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email: "strava-e2e@example.com", secret: LOGIN_SECRET, name: "Strava Tester" },
  });
  expect(response.status(), "test-login").toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  const init = await context.request.get("/api/export/json");
  expect(init.status(), "initialize fresh user database").toBe(200);
  const sqlite = new Database(path.join(usersDir, `${body.user.id}.db`));
  try {
    sqlite.pragma("busy_timeout = 5000");
    sqlite
      .prepare(
        "insert into settings (key, value, updated_at) values ('onboarding.status', 'skipped', unixepoch() * 1000) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
      )
      .run();
  } finally {
    sqlite.close();
  }
  const page = await context.newPage();
  return { context, page };
}

test("connects Strava against a fake API and shows the imported workout with a badge", async ({
  browser,
}) => {
  const startedAt = new Date(Date.now() - 5 * 60_000);
  const activity: FakeActivity = {
    id: 777_001,
    name: "E2E Morning Run",
    type: "Run",
    sport_type: "Run",
    start_date: startedAt.toISOString(),
    start_date_local: startedAt.toISOString(),
    elapsed_time: 1500,
    moving_time: 1480,
    distance: 4200,
    calories: 280,
    average_heartrate: 141,
  };

  const fake = await startFakeStrava(activity);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-strava-e2e-"));
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let child: ChildProcess | null = null;
  let serverLogs = "";
  let context: Awaited<ReturnType<typeof signIn>>["context"] | null = null;

  try {
    child = spawn(
      process.execPath,
      [
        path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next"),
        "start",
        "-p",
        String(port),
      ],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          DATABASE_PATH: path.join(tmpDir, "planner.db"),
          SYSTEM_DATABASE_PATH: path.join(tmpDir, "planner.system.db"),
          USERS_DIR: path.join(tmpDir, "planner-users"),
          BACKUP_DIR: path.join(tmpDir, "backups"),
          SESSION_SECRET,
          E2E_TEST_LOGIN_SECRET: LOGIN_SECRET,
          E2E_ALLOW_TEST_LOGIN: "1",
          NEXT_TELEMETRY_DISABLED: "1",
          APP_URL: "",
          STRAVA_CLIENT_ID: "strava-e2e-client",
          STRAVA_CLIENT_SECRET: "strava-e2e-secret",
          STRAVA_WEBHOOK_VERIFY_TOKEN: "strava-e2e-verify",
          STRAVA_API_BASE: `${fake.baseUrl}/api/v3`,
          STRAVA_OAUTH_BASE: fake.baseUrl,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    child.stdout?.on("data", (chunk) => {
      serverLogs += String(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      serverLogs += String(chunk);
    });
    await waitForServer(baseUrl, child, () => serverLogs);

    const signedIn = await signIn(browser, baseUrl, path.join(tmpDir, "planner-users"));
    context = signedIn.context;
    const { page } = signedIn;

    await page.goto("/settings/integrations");
    await expect(page.getByRole("heading", { name: "Integrations", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Strava" })).toBeVisible();

    await page.getByRole("link", { name: "Connect Strava" }).click();
    await expect(page).toHaveURL(/\/settings\/integrations\?success=strava_connected/);
    await expect(page.getByText("Strava connected and recent activities imported.")).toBeVisible();
    await expect(page.getByText("Connected as Test Athlete", { exact: true })).toBeVisible();
    await expect(page.getByText(/1 activity/)).toBeVisible();

    await page.goto("/gym/log");
    await expect(page.getByRole("heading", { name: "Log Workout", level: 1 })).toBeAttached();
    await expect(page.locator("body")).toContainText("cardio");
    await expect(page.getByText("From Strava").first()).toBeVisible();
    await expect(page.getByText(/From Strava/).first()).toBeVisible();

    await page.goto("/gym/records");
    await expect(page.getByRole("heading", { name: "Records", level: 1 })).toBeAttached();
    await expect(page.getByText("From Strava").first()).toBeVisible();

    // Webhook endpoint is public and answers the Strava verification challenge.
    const challenge = await fetch(
      `${baseUrl}/api/integrations/strava/webhook?hub.mode=subscribe&hub.verify_token=strava-e2e-verify&hub.challenge=abc123`,
    );
    expect(challenge.status).toBe(200);
    expect(await challenge.json()).toEqual({ "hub.challenge": "abc123" });

    // A forged deauthorization event is ignored with 200 when the subscription id is unknown.
    const forged = await fetch(`${baseUrl}/api/integrations/strava/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        object_type: "athlete",
        object_id: 4242,
        aspect_type: "update",
        owner_id: 4242,
        subscription_id: 999999,
        updates: { authorized: "false" },
      }),
    });
    expect(forged.status).toBe(200);
    expect(await forged.json()).toMatchObject({ ok: true, handled: false, action: "ignored" });
  } finally {
    if (context) await context.close().catch(() => undefined);
    if (child && child.exitCode == null) {
      child.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          child?.kill("SIGKILL");
          resolve();
        }, 3000);
        child?.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    await fake.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
