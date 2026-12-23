import fs from "node:fs";
import path from "node:path";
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

const ROUTE_ID_EXCLUSION_NOTE =
  "/settings/agent/actions/[id] needs a real agent action id and is covered by the agent e2e specs.";
const SWEEP_EXCLUDED_DYNAMIC_ROUTES = new Set(["/settings/agent/actions/[id]"]);

/** Reads the App Router pages so the sweep list can be checked against the real tree. */
function appPageRoutes(dir: string, segments: string[] = []): string[] {
  const routes: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      routes.push(...appPageRoutes(child, [...segments, entry.name]));
    } else if (entry.name === "page.tsx") {
      routes.push(`/${segments.join("/")}`);
    }
  }
  return routes;
}

function matchesDynamicPage(pattern: string, route: string): boolean {
  const expected = pattern.split("/");
  const actual = route.split("/");
  if (expected.length !== actual.length) return false;
  return expected.every((segment, index) =>
    segment.startsWith("[") ? actual[index].length > 0 : segment === actual[index],
  );
}

/**
 * Derives the expected route coverage from `src/app/(lifeos)` instead of a
 * hard-coded length, so adding a page fails with a clear message until it is
 * represented in `allRoutes().lifeos` (and later additions never stall on a
 * stale count assertion).
 */
function assertLifeosRouteCoverage(): { lifeos: string[]; hunter: string[] } {
  const { lifeos, hunter } = allRoutes();
  const pages = appPageRoutes(path.join(process.cwd(), "src/app/(lifeos)"));
  // /e2e/** pages are test-only triggers that 404 outside the e2e server.
  const staticRoutes = pages.filter((route) => !route.includes("[") && !route.startsWith("/e2e/")).sort();
  const expectedDynamicPages = pages
    .filter((route) => route.includes("[") && !SWEEP_EXCLUDED_DYNAMIC_ROUTES.has(route))
    .sort();

  const missingStatic = staticRoutes.filter((route) => !lifeos.includes(route));
  expect(
    missingStatic,
    `allRoutes().lifeos is missing static page routes from src/app/(lifeos): ${missingStatic.join(", ")}`,
  ).toEqual([]);

  const missingDynamic = expectedDynamicPages.filter(
    (pattern) => !lifeos.some((route) => matchesDynamicPage(pattern, route)),
  );
  expect(
    missingDynamic,
    `allRoutes().lifeos is missing a concrete URL for dynamic pages: ${missingDynamic.join(", ")}`,
  ).toEqual([]);

  const duplicates = lifeos.filter((route, index) => lifeos.indexOf(route) !== index);
  expect(
    duplicates,
    `allRoutes().lifeos has duplicate routes: ${[...new Set(duplicates)].join(", ")}`,
  ).toEqual([]);
  const routeOverlap = lifeos.filter((route) => hunter.includes(route));
  expect(
    routeOverlap,
    `Routes listed in both lifeos and hunter: ${routeOverlap.join(", ")}`,
  ).toEqual([]);
  expect(lifeos, "Life OS route list must have unique entries").toHaveLength(
    staticRoutes.length + expectedDynamicPages.length,
  );
  expect(
    hunter,
    `Hunter routes must stay at 4 (the excluded dynamic route ${ROUTE_ID_EXCLUSION_NOTE})`,
  ).toHaveLength(4);
  return { lifeos, hunter };
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme} theme`, () => {
    test(`${theme}: all 39 Life OS + 4 Hunter routes return 200 without console errors`, async ({
      page,
    }) => {
      const { lifeos, hunter } = assertLifeosRouteCoverage();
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
          .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")), {
            message: `${route} theme class`,
          })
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

  test("all 39 Life OS + 4 Hunter routes redirect to /login", async ({ page }) => {
    const { lifeos, hunter } = assertLifeosRouteCoverage();
    const routes = [...lifeos, ...hunter];
    expect(routes).toHaveLength(lifeos.length + 4);

    for (const route of routes) {
      await page.goto(route);
      expect(page.url(), `${route} redirect`).toMatch(/\/login\?next=/);
    }
  });
});
