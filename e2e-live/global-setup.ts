import { execFileSync } from "node:child_process";
import {
  LIVE_DATABASE_PATH,
  LIVE_DEV_MAIL_DIR,
  LIVE_E2E_PASSWORD,
  LIVE_SESSION_SECRET,
} from "./env";

export default async function globalSetup(): Promise<void> {
  execFileSync("npx", ["tsx", "scripts/e2e-db.ts", "seed"], {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_PATH: LIVE_DATABASE_PATH,
      DEV_MAIL_DIR: LIVE_DEV_MAIL_DIR,
      APP_PASSWORD: LIVE_E2E_PASSWORD,
      SESSION_SECRET: LIVE_SESSION_SECRET,
      AGENT_ALLOW_PRIVATE_BASE_URL: "1",
    },
  });
}
