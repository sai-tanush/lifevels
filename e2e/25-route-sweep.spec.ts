import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { addDays, todayISO, uniqueName, withE2eDb } from "./helpers";

type RouteIds = {
  goalId: string;
  trackerId: string;
  learningFieldId: string;
  accountId: string;
  holdingId: string;
};

function resolveRouteIds(): RouteIds {
  return withE2eDb((sqlite) => {
    let goal = sqlite.prepare("select id from goals limit 1").get() as
      | { id: string }
      | undefined;
    if (!goal) {
      const id = randomUUID();
      const title = uniqueName("Route sweep goal");
      const year = todayISO().slice(0, 4);
      sqlite
        .prepare(
          "insert into goals (id, title, level, period_start, period_end) values (?, ?, 'year', ?, ?)",
        )
        .run(id, title, `${year}-01-01`, `${year}-12-31`);
      goal = { id };
    }

    let tracker = sqlite.prepare("select id from trackers limit 1").get() as
      | { id: string }
      | undefined;
    if (!tracker) {
      const id = randomUUID();
      sqlite
        .prepare("insert into trackers (id, name, kind) values (?, ?, 'bool')")
        .run(id, uniqueName("Route sweep tracker"));
      tracker = { id };
    }

    let field = sqlite.prepare("select id from learning_fields limit 1").get() as
      | { id: string }
      | undefined;
    if (!field) {
      const id = randomUUID();
      sqlite
        .prepare("insert into learning_fields (id, name) values (?, ?)")
        .run(id, uniqueName("Route sweep field"));
      field = { id };
    }

    let account = sqlite.prepare("select id from fin_accounts limit 1").get() as
      | { id: string }
      | undefined;
    if (!account) {
      const id = randomUUID();
      sqlite
        .prepare("insert into fin_accounts (id, name, opening_date) values (?, ?, ?)")
        .run(id, uniqueName("Route sweep account"), todayISO());
      account = { id };
    }

    let holding = sqlite.prepare("select id from inv_holdings limit 1").get() as
      | { id: string }
      | undefined;
    if (!holding) {
      const id = randomUUID();
      sqlite
        .prepare("insert into inv_holdings (id, name) values (?, ?)")
        .run(id, uniqueName("Route sweep holding"));
      holding = { id };
    }

    return {
      goalId: goal.id,
      trackerId: tracker.id,
      learningFieldId: field.id,
      accountId: account.id,
      holdingId: holding.id,
    };
  });
}

function weekStartFor(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  return addDays(iso, -offset);
}

function allRoutes(): { lifeos: string[]; hunter: string[] } {
  const today = todayISO();
  const ids = resolveRouteIds();
  const weekStart = weekStartFor(today);
  return {
    lifeos: [
      "/analytics",
      "/body",
      "/calendar",
      `/daily/${today}`,
      "/daily",
      "/dashboard",
      `/finance/accounts/${ids.accountId}`,
      "/finance/accounts",
      "/finance/budgets",
      "/finance/categories",
      "/finance/import",
      "/finance",
      "/finance/recurring",
      "/finance/savings",
      "/finance/spending",
      "/finance/transactions",
      `/finance/investments/${ids.holdingId}`,
      "/finance/investments",
      `/goals/${ids.goalId}`,
      "/goals",
      "/goals/week",
      `/hobbies/${ids.trackerId}`,
      "/hobbies",
      `/learning/${ids.learningFieldId}`,
      "/learning",
      `/reviews/week/${weekStart}`,
      "/reviews",
      "/settings/account",
      "/settings/areas",
      "/settings/data",
      "/settings/integrations",
      "/settings/notifications",
      "/settings/preferences",
      "/settings",
      "/tasks",
      "/vision",
    ],
    hunter: ["/gym", "/gym/log", "/gym/quest", "/gym/records"],
  };
}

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
