import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 4710);
const REMOTE_BASE_URL = process.env.E2E_BASE_URL?.trim();
const BASE_URL = REMOTE_BASE_URL || `http://127.0.0.1:${PORT}`;
const USE_REMOTE_SERVER = Boolean(REMOTE_BASE_URL);

const E2E_ENV = {
  DATABASE_PATH: process.env.DATABASE_PATH?.trim() || "./data/e2e.db",
  BACKUP_DIR: "./data/e2e-backups",
  APP_PASSWORD: "e2e",
  SIGNUP_MODE: "open",
  SESSION_SECRET: "e2e-session-secret-please-change-0123456789abcdef",
  NEXT_TELEMETRY_DISABLED: "1",
  E2E_TEST_LOGIN_SECRET: "e2e-test-login-secret-please-change-0123456789",
  E2E_ALLOW_TEST_LOGIN: "1",
  GOOGLE_CLIENT_ID: "e2e-gmail.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "e2e-gmail-secret",
  GMAIL_ALERTS_ENABLED: "true",
  GMAIL_API_BASE: "http://127.0.0.1:4892",
  GMAIL_OAUTH_BASE: "http://127.0.0.1:4892",
  DEV_MAIL_DIR: process.env.DEV_MAIL_DIR?.trim() || "./data/e2e-dev-mail",
  AGENT_ALLOW_PRIVATE_BASE_URL: "1",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  globalSetup: USE_REMOTE_SERVER ? undefined : "./e2e/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: { channel: "chrome" },
    },
    {
      name: "desktop",
      testMatch: /.*\.spec\.ts/,
      testIgnore: /responsive\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        channel: "chrome",
        viewport: { width: 1280, height: 900 },
        storageState: "e2e/.auth/user.json",
      },
    },
    {
      name: "mobile",
      // Core flows run on mobile with sheet-aware helpers; desktop-only cases
      // are skipped inside the shared specs. 15-responsive is mobile-only.
      testMatch: [
        /04-tasks\.spec\.ts/,
        /05-daily\.spec\.ts/,
        /08-hobbies\.spec\.ts/,
        /09-body\.spec\.ts/,
        /10-learning\.spec\.ts/,
        /11-finance\.spec\.ts/,
        /13-gym\.spec\.ts/,
        /14-platform\.spec\.ts/,
        /15-responsive\.spec\.ts/,
        /25-route-sweep\.spec\.ts/,
        /26-accounts\.spec\.ts/,
        /36-tours\.spec\.ts/,
      ],
      dependencies: ["setup"],
      use: {
        ...devices["Pixel 7"],
        channel: "chrome",
        viewport: { width: 412, height: 915 },
        storageState: "e2e/.auth/user.json",
      },
    },
  ],
  // E2E_BASE_URL targets an already-running server (e.g. the Docker Compose
  // stack): skip the local build, DB reset and seeding entirely.
  webServer: USE_REMOTE_SERVER
    ? undefined
    : {
        // Reset the test DB before the server starts; globalSetup migrates + seeds it
        // (Playwright starts webServer before globalSetup). Build workers get isolated
        // temp DBs via the preload so parallel page-data collection never locks the file.
        command:
          'npx tsx scripts/e2e-db.ts reset && E2E_BUILD_ISOLATE=1 NODE_OPTIONS="--require ./e2e/build-db-isolation.cjs" npm run build && npm run start',
        url: BASE_URL,
        env: { ...E2E_ENV, PORT: String(PORT) },
        reuseExistingServer: false,
        timeout: 240_000,
        stdout: "pipe",
        stderr: "pipe",
      },
});
