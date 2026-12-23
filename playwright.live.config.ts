import { defineConfig } from "@playwright/test";
import {
  LIVE_DATABASE_PATH,
  LIVE_DEV_MAIL_DIR,
  LIVE_E2E_PASSWORD,
  LIVE_SESSION_SECRET,
} from "./e2e-live/env";

const PORT = Number(process.env.E2E_LIVE_PORT ?? 4772);
const BASE_URL = `http://127.0.0.1:${PORT}`;

const LIVE_ENV = {
  DATABASE_PATH: LIVE_DATABASE_PATH,
  APP_PASSWORD: LIVE_E2E_PASSWORD,
  SIGNUP_MODE: "open",
  SESSION_SECRET: LIVE_SESSION_SECRET,
  NEXT_TELEMETRY_DISABLED: "1",
  E2E_TEST_LOGIN_SECRET: "e2e-live-test-login-secret-please-change-0123456789",
  E2E_ALLOW_TEST_LOGIN: "1",
  GOOGLE_CLIENT_ID: "e2e-live-gmail.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "e2e-live-gmail-secret",
  GMAIL_ALERTS_ENABLED: "true",
  GMAIL_API_BASE: "http://127.0.0.1:4892",
  GMAIL_OAUTH_BASE: "http://127.0.0.1:4892",
  DEV_MAIL_DIR: LIVE_DEV_MAIL_DIR,
  AGENT_ALLOW_PRIVATE_BASE_URL: "1",
};

export default defineConfig({
  testDir: "./e2e-live",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report/live", open: "never" }],
  ],
  globalSetup: "./e2e-live/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: { channel: "chrome" },
    },
    {
      name: "live",
      testMatch: /.*\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        channel: "chrome",
        viewport: { width: 1280, height: 900 },
        storageState: "e2e-live/.auth/user.json",
      },
    },
  ],
  webServer: {
    command:
      'npx tsx scripts/e2e-db.ts reset && E2E_BUILD_ISOLATE=1 NODE_OPTIONS="--require ./e2e/build-db-isolation.cjs" npm run build && npm run start',
    url: BASE_URL,
    env: { ...LIVE_ENV, PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
