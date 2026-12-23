import fs from "node:fs";
import path from "node:path";
import { test as setup, expect } from "@playwright/test";
import { submitOwnerPassword } from "../e2e/helpers";
import { LIVE_E2E_PASSWORD } from "./env";

const authFile = path.resolve(process.cwd(), "e2e-live/.auth/user.json");

setup("authenticate", async ({ page }) => {
  fs.mkdirSync(path.dirname(authFile), { recursive: true });
  await page.goto("/login");
  await submitOwnerPassword(page, LIVE_E2E_PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.context().storageState({ path: authFile });
});
