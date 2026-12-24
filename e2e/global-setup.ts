import { execFileSync } from "node:child_process";

const E2E_ENV = {
  DATABASE_PATH: process.env.DATABASE_PATH?.trim() || "./data/e2e.db",
  APP_PASSWORD: "e2e",
  SESSION_SECRET: "e2e-session-secret-please-change-0123456789abcdef",
};

export default async function globalSetup(): Promise<void> {
  execFileSync("npx", ["tsx", "scripts/e2e-db.ts", "seed"], {
    stdio: "inherit",
    env: { ...process.env, ...E2E_ENV },
  });
}
