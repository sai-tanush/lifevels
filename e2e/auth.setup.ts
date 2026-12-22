import fs from "node:fs";
import path from "node:path";
import { test as setup, expect } from "@playwright/test";

const authFile = path.resolve(process.cwd(), "e2e/.auth/user.json");
const E2E_PASSWORD = process.env.E2E_PASSWORD ?? "e2e";

setup("authenticate", async ({ page }) => {
  fs.mkdirSync(path.dirname(authFile), { recursive: true });
  await page.goto("/login");
  await page.getByLabel("Password").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.context().storageState({ path: authFile });
});
