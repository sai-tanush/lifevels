import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  assertNoRegressions,
  collectAxeFindings,
  injectAxe,
  runPageChecks,
  trackPageErrors,
  waitForRouteReady,
  type FindingDraft,
} from "../scripts/ui-audit/checks";
import { withE2eDb } from "./helpers";

const AUTH_FILE = path.resolve(process.cwd(), "e2e/.auth/user.json");

function clearPendingState(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from agent_actions where status = 'proposed'").run();
    sqlite.prepare("delete from alert_inbox where status = 'pending'").run();
  });
}

function seedPendingProposals(count: number): string[] {
  if (count === 0) return [];
  const stamp = Date.now().toString(36);
  const ids = Array.from(
    { length: count },
    (_, index) => `audit-${stamp}-${Math.random().toString(36).slice(2, 8)}-${index}`,
  );
  withE2eDb((sqlite) => {
    const insert = sqlite.prepare(
      `insert into agent_actions
        (id, source, tool, input_json, preview_json, status, fingerprint, created_at)
       values (?, 'api', 'add_task', ?, ?, 'proposed', ?, ?)`,
    );
    const now = Date.now();
    const seed = sqlite.transaction((rows: string[]) => {
      for (const id of rows) {
        const title = `Audit pending ${id}`;
        insert.run(
          id,
          JSON.stringify({ title }),
          JSON.stringify({
            title: `Add task: ${title}`,
            lines: [`Title: ${title}`],
            risk: "write",
          }),
          id,
          now,
        );
      }
    });
    seed(ids);
  });
  return ids;
}

function deletePendingProposals(ids: string[]): void {
  if (ids.length === 0) return;
  withE2eDb((sqlite) => {
    const remove = sqlite.prepare("delete from agent_actions where id = ?");
    const cleanup = sqlite.transaction((rows: string[]) => {
      for (const id of rows) remove.run(id);
    });
    cleanup(ids);
  });
}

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
      clearPendingState();
      const seededIds = seedPendingProposals(1);
      const page = await context.newPage();
      const tracker = trackPageErrors(page);
      try {
        for (const route of ROUTES) {
          tracker.clear();
          const response = await page.goto(route, { waitUntil: "load", timeout: 30_000 });
          expect(response?.status(), `${route} status`).toBe(200);
          await waitForRouteReady(page, theme);
          if (route !== "/gym" && route !== "/welcome") {
            await expect(page.getByTestId("agent-pending-badge")).toHaveText("1");
          }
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
        deletePendingProposals(seededIds);
      }
    });
  }
}

test("launcher accessible name follows the pending count and stays axe-clean", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("theme", "light");
    } catch {
      // storage unavailable
    }
  });

  for (const width of [390, 1280] as const) {
    await page.setViewportSize({ width, height: width <= 400 ? 844 : 900 });
    for (const count of [0, 1, 12, 100] as const) {
      clearPendingState();
      const seededIds = seedPendingProposals(count);
      try {
        await page.goto("/dashboard", { waitUntil: "load", timeout: 30_000 });
        await waitForRouteReady(page, "light");
        const badgeText = count > 99 ? "99+" : String(count);
        if (count === 0) {
          await expect(page.getByTestId("agent-pending-badge")).toHaveCount(0);
        } else {
          await expect(page.getByTestId("agent-pending-badge")).toHaveText(badgeText);
        }
        const name = count > 0 ? `Ask Planvell, ${badgeText} waiting for you` : "Ask Planvell";
        await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
        await injectAxe(page);
        const axe = (await collectAxeFindings(page)).filter((finding) => finding.type === "axe");
        expect(axe, `${width}px with ${count} pending`).toEqual([]);
      } finally {
        deletePendingProposals(seededIds);
      }
    }
  }
});
