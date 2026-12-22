import fs from "node:fs";
import path from "node:path";
import { test as setup, expect } from "@playwright/test";
import { E2E_PASSWORD, submitOwnerPassword } from "./helpers";

const authFile = path.resolve(process.cwd(), "e2e/.auth/user.json");

setup("authenticate", async ({ page }) => {
  fs.mkdirSync(path.dirname(authFile), { recursive: true });
  await page.goto("/login");
  await submitOwnerPassword(page, E2E_PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.context().storageState({ path: authFile });
});
