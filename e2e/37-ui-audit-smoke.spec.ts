import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  assertNoRegressions,
  runPageChecks,
  trackPageErrors,
  waitForRouteReady,
  type FindingDraft,
} from "../scripts/ui-audit/checks";

const AUTH_FILE = path.resolve(process.cwd(), "e2e/.auth/user.json");

const ROUTES = [
  "/dashboard",
  "/tasks?view=today",
  "/finance",
  "/gym",
  "/settings/integrations",
  "/welcome",
];

for (const theme of ["light", "dark"] as const) {
  for (const width of [390, 1280] as const) {
    test(`reduced UI audit: ${theme} @ ${width}px`, async ({ browser, baseURL }) => {
      test.setTimeout(180_000);
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: width <= 400 ? 844 : 900 },
        reducedMotion: "reduce",
        storageState: AUTH_FILE,
      });
      await context.addInitScript((value) => {
        try {
          window.localStorage.setItem("theme", value);
        } catch {
          // storage unavailable
        }
      }, theme);
      const page = await context.newPage();
      const tracker = trackPageErrors(page);
      try {
        for (const route of ROUTES) {
          tracker.clear();
          const response = await page.goto(route, { waitUntil: "load", timeout: 30_000 });
          expect(response?.status(), `${route} status`).toBe(200);
          await waitForRouteReady(page, theme);
          const checks = await runPageChecks(page, { route, width, theme });
          const drafts: FindingDraft[] = [
            ...checks,
            ...[...new Set(tracker.consoleErrors)].map((message) => ({
              type: "console-error" as const,
              message,
            })),
          ];
          assertNoRegressions(drafts, `${theme} @ ${width}px ${route}`);
        }
      } finally {
        await context.close();
      }
    });
  }
}
