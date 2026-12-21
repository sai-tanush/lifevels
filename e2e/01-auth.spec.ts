import { test, expect } from "@playwright/test";

const E2E_PASSWORD = process.env.E2E_PASSWORD ?? "e2e";

test.describe("unauthenticated", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("wrong password shows an error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "That password is not right. Try again." }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("login redirects to the dashboard", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Password").fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  });

  test("protected route redirects to login and returns after sign in", async ({ page }) => {
    await page.goto("/tasks?view=upcoming");
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel("Password").fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/tasks\?view=upcoming$/);
    await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  });
});

test.describe("authenticated", () => {
  test("logout clears the session", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });
});
