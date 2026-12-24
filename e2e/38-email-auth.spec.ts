import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { uniqueName } from "./helpers";
import { countDevMail, tokenFromMail, waitForMail } from "./mail";

const PASSWORD = "correct-horse-battery";
const NEW_PASSWORD = "another-long-password";
const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const DATABASE_PATH = path.resolve(
  process.cwd(),
  process.env.DATABASE_PATH?.trim() || "data/e2e.db",
);
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DATABASE_PATH.replace(/\.db$/i, "-users");

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `authmail-${prefix}-${stamp}@example.com`;
}

async function clickAndWaitForAction(page: Page, locator: Locator): Promise<void> {
  const started = page.waitForRequest((request) => request.method() === "POST");
  await locator.click();
  await started;
}

async function completeSignup(
  page: Page,
  { name, email, password = PASSWORD }: { name: string; email: string; password?: string },
): Promise<void> {
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText("If that address can sign up, we've sent a link.")).toBeVisible();
}

async function confirmEmailFromMailbox(page: Page, email: string): Promise<void> {
  const mail = await waitForMail({ to: email, template: "verify_email" });
  const token = tokenFromMail(mail);
  await page.goto(`/verify-email?token=${encodeURIComponent(token)}`);
  await expect(page.getByRole("button", { name: "Confirm email" })).toBeVisible();
  await expect(page).toHaveURL(/\/verify-email$/);
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(page).toHaveURL(/\/login\?verified=1$/);
  await expect(page.getByText("Your email is confirmed. Sign in to continue.")).toBeVisible();
  await waitForMail({ to: email, template: "welcome" });
}

async function signInWithEmail(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function skipWelcomeIfShown(page: Page): Promise<void> {
  const skip = page.getByRole("button", { name: "Skip setup" });
  const dashboard = page.getByRole("heading", { name: "Dashboard", level: 1 });
  await skip.or(dashboard).first().waitFor();
  if (await skip.isVisible()) {
    await skip.click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

test.describe("email and password auth", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("signs up, confirms the email, signs in and signs out", async ({ page }) => {
    const email = uniqueEmail("signup");
    await completeSignup(page, { name: "Email Auth", email });

    await confirmEmailFromMailbox(page, email);
    await signInWithEmail(page, email, PASSWORD);
    await skipWelcomeIfShown(page);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("blocks unverified login and rate limits resending the link", async ({ page }) => {
    const email = uniqueEmail("unverified");
    await completeSignup(page, { name: "Unverified User", email });

    await page.goto("/login");
    await signInWithEmail(page, email, PASSWORD);
    await expect(
      page.getByRole("alert").filter({ hasText: "Confirm your email first." }),
    ).toBeVisible();

    const resendLabel = "Resend link";
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const button = page.getByRole("button", { name: resendLabel });
      await clickAndWaitForAction(page, button);
      await expect(page.getByRole("button", { name: resendLabel })).toBeEnabled();
    }
    await expect.poll(async () => countDevMail(email, "verify_email"), { timeout: 15_000 }).toBe(4);

    const limited = page.getByRole("button", { name: resendLabel });
    await clickAndWaitForAction(page, limited);
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Too many tries. Wait a few minutes and try again." }),
    ).toBeVisible();
  });

  test("forgot password resets the password and invalidates old sessions", async ({
    page,
    browser,
    baseURL,
  }) => {
    const email = uniqueEmail("reset");
    await completeSignup(page, { name: "Reset User", email });
    await confirmEmailFromMailbox(page, email);
    await signInWithEmail(page, email, PASSWORD);
    await skipWelcomeIfShown(page);

    const otherContext = await browser.newContext({
      baseURL: baseURL!,
      storageState: { cookies: [], origins: [] },
    });
    try {
      const otherPage = await otherContext.newPage();
      await otherPage.goto("/forgot-password");
      await otherPage.getByLabel("Email").fill(email);
      await otherPage.getByRole("button", { name: "Send reset link" }).click();
      await expect(
        otherPage.getByText("If that address has an account, we've sent a reset link."),
      ).toBeVisible();

      const resetMail = await waitForMail({ to: email, template: "password_reset" });
      const token = tokenFromMail(resetMail);
      await otherPage.goto(`/reset-password?token=${encodeURIComponent(token)}`);
      await expect(otherPage).toHaveURL(/\/reset-password$/);
      await otherPage.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
      await otherPage.getByLabel("Confirm new password", { exact: true }).fill(NEW_PASSWORD);
      await otherPage.getByRole("button", { name: "Reset password" }).click();
      await expect(otherPage).toHaveURL(/\/login\?reset=1$/);
      await expect(
        otherPage.getByText("Your password was reset. Sign in with your new password."),
      ).toBeVisible();
    } finally {
      await otherContext.close();
    }

    // The first session cookie is now stale and is rejected.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?error=session_expired$/);
    await expect(page.getByText("Your session ended. Sign in again.")).toBeVisible();

    // The old password no longer works.
    await signInWithEmail(page, email, PASSWORD);
    await expect(
      page.getByRole("alert").filter({ hasText: "Email or password is wrong." }),
    ).toBeVisible();

    // The new one does.
    await signInWithEmail(page, email, NEW_PASSWORD);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("a second user cannot see the first user's data", async ({ page, browser, baseURL }) => {
    const email = uniqueEmail("iso-a");
    await completeSignup(page, { name: "Isolation A", email });
    await confirmEmailFromMailbox(page, email);
    await signInWithEmail(page, email, PASSWORD);
    await skipWelcomeIfShown(page);

    const taskTitle = uniqueName("Email auth task");
    await page.goto("/tasks?view=today");
    await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
    await page.getByLabel("Quick add task").fill(taskTitle);
    await page.getByLabel("Quick add task").press("Enter");
    await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();

    const contextB = await browser.newContext({
      baseURL: baseURL!,
      storageState: { cookies: [], origins: [] },
    });
    try {
      const emailB = uniqueEmail("iso-b");
      const login = await contextB.request.post("/api/auth/test-login", {
        data: { email: emailB, secret: TEST_LOGIN_SECRET },
      });
      expect(login.status()).toBe(200);
      const body = (await login.json()) as { user: { id: string } };

      const init = await contextB.request.get("/api/export/json");
      expect(init.status()).toBe(200);
      const userDbPath = path.join(USERS_DIR, `${body.user.id}.db`);
      const sqlite = new Database(userDbPath);
      try {
        sqlite
          .prepare(
            "insert into settings (key, value, updated_at) values ('onboarding.status', 'skipped', unixepoch() * 1000) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
          )
          .run();
      } finally {
        sqlite.close();
      }

      const exportB = await contextB.request.get("/api/export/json");
      expect(exportB.status()).toBe(200);
      expect(await exportB.text()).not.toContain(taskTitle);

      const pageB = await contextB.newPage();
      await pageB.goto("/tasks?view=today");
      await expect(pageB.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
      await expect(pageB.locator("body")).not.toContainText(taskTitle);

      await page.goto("/tasks?view=today");
      await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();
    } finally {
      await contextB.close();
    }
  });

  test("Settings lets a Google-only user set and change a password and sign out everywhere", async ({
    browser,
    baseURL,
  }) => {
    const email = uniqueEmail("settings");
    const empty = { cookies: [], origins: [] };
    const contextA = await browser.newContext({ baseURL: baseURL!, storageState: empty });
    const contextC = await browser.newContext({ baseURL: baseURL!, storageState: empty });
    try {
      const signIn = async (context: typeof contextA) => {
        const response = await context.request.post("/api/auth/test-login", {
          data: { email, secret: TEST_LOGIN_SECRET },
        });
        expect(response.status()).toBe(200);
        return (await response.json()) as { user: { id: string } };
      };

      const first = await signIn(contextA);
      const init = await contextA.request.get("/api/export/json");
      expect(init.status()).toBe(200);
      const userDbPath = path.join(USERS_DIR, `${first.user.id}.db`);
      const sqlite = new Database(userDbPath);
      try {
        sqlite
          .prepare(
            "insert into settings (key, value, updated_at) values ('onboarding.status', 'skipped', unixepoch() * 1000) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
          )
          .run();
      } finally {
        sqlite.close();
      }

      const pageA = await contextA.newPage();
      await pageA.goto("/settings/account");
      await expect(pageA.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
      await expect(pageA.getByText("Email verified")).toBeVisible();

      await pageA.getByLabel("New password", { exact: true }).fill(PASSWORD);
      await pageA.getByLabel("Confirm new password", { exact: true }).fill(PASSWORD);
      await pageA.getByRole("button", { name: "Set password" }).click();
      await expect(pageA.getByRole("button", { name: "Change password" })).toBeVisible();

      await pageA.getByLabel("Current password", { exact: true }).fill("not-the-password");
      await pageA.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
      await pageA.getByLabel("Confirm new password", { exact: true }).fill(NEW_PASSWORD);
      await pageA.getByRole("button", { name: "Change password" }).click();
      await expect(
        pageA.getByRole("alert").filter({ hasText: "Current password is wrong." }),
      ).toBeVisible();

      await pageA.getByLabel("Current password", { exact: true }).fill(PASSWORD);
      await pageA.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
      await pageA.getByLabel("Confirm new password", { exact: true }).fill(NEW_PASSWORD);
      await pageA.getByRole("button", { name: "Change password" }).click();
      await expect(
        pageA.getByText("Password changed. Other devices were signed out."),
      ).toBeVisible();

      await signIn(contextC);
      expect((await contextC.request.get("/api/auth/me")).status()).toBe(200);

      await pageA.getByRole("button", { name: "Sign out everywhere" }).click();
      await expect(pageA.getByText("Signed out on all other devices.")).toBeVisible();
      expect((await contextA.request.get("/api/auth/me")).status()).toBe(200);
      expect((await contextC.request.get("/api/auth/me")).status()).toBe(401);
    } finally {
      await contextA.close();
      await contextC.close();
    }
  });

  test("auth pages send Cache-Control no-store and token pages send no-referrer", async ({
    request,
  }) => {
    for (const path of [
      "/login",
      "/signup",
      "/verify-email",
      "/forgot-password",
      "/reset-password",
    ]) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
      expect(response.headers()["cache-control"] ?? "", path).toContain("no-store");
    }
    for (const path of ["/verify-email", "/reset-password"]) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.headers()["referrer-policy"], path).toBe("no-referrer");
    }
  });

  test.describe("mobile viewport", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("sign up and sign in pages fit and password visibility toggles", async ({ page }) => {
      await page.goto("/signup");
      await expect(
        page.getByRole("heading", { name: "Create your account", level: 1 }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);

      const signupPassword = page.getByLabel("Password", { exact: true });
      await signupPassword.fill("a-long-mobile-password");
      await page.getByRole("button", { name: "Show password" }).click();
      await expect(signupPassword).toHaveAttribute("type", "text");
      await page.getByRole("button", { name: "Hide password" }).click();
      await expect(signupPassword).toHaveAttribute("type", "password");

      await page.goto("/login");
      await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Forgot password?" })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);
    });
  });
});

test("settings account sends Cache-Control no-store", async ({ request }) => {
  const response = await request.get("/settings/account", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"] ?? "").toContain("no-store");
});
