import { expect, test, type Page } from "@playwright/test";
import { allRoutes } from "./route-list";

function trackConsoleErrors(page: Page): { errors: string[]; clear: () => void } {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      const location = message.location();
      const where = location.url ? ` (${location.url}:${location.lineNumber})` : "";
      errors.push(`${message.text()}${where}`);
    }
  });
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  return { errors, clear: () => errors.splice(0, errors.length) };
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme} theme`, () => {
    test(`${theme}: all 36 Life OS + 4 Hunter routes return 200 without console errors`, async ({
      page,
    }) => {
      const { lifeos, hunter } = allRoutes();
      expect(lifeos).toHaveLength(36);
      expect(hunter).toHaveLength(4);
      const routes = [...lifeos, ...hunter];
      const tracker = trackConsoleErrors(page);

      await page.addInitScript((value) => {
        try {
          window.localStorage.setItem("theme", value);
        } catch {
          // storage unavailable on about:blank
        }
      }, theme);

      for (const route of routes) {
        tracker.clear();
        const response = await page.goto(route, { waitUntil: "networkidle" });
        expect(response?.status(), `${route} status`).toBe(200);
        await expect
          .poll(
            () =>
              page.evaluate(() =>
                document.documentElement.classList.contains("dark"),
              ),
            { message: `${route} theme class` },
          )
          .toBe(theme === "dark");
        await expect(page.locator("body"), `${route} error boundary`).not.toContainText(
          "Application error",
        );
        await expect(page.locator("body"), `${route} not found`).not.toContainText(
          "This page could not be found",
        );
        await page.waitForTimeout(100);
        expect(tracker.errors, `console errors on ${route}`).toEqual([]);
      }
    });
  });
}

test.describe("unauthenticated", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("all 36 Life OS + 4 Hunter routes redirect to /login", async ({ page }) => {
    const { lifeos, hunter } = allRoutes();
    const routes = [...lifeos, ...hunter];
    expect(routes).toHaveLength(40);

    for (const route of routes) {
      await page.goto(route);
      expect(page.url(), `${route} redirect`).toMatch(/\/login\?next=/);
    }
  });
});
