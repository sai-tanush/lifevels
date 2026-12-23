import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "@playwright/test";
import { waitForHydrated } from "./helpers";

const SYSTEM_DB_PATH = path.resolve(process.cwd(), "data/e2e.system.db");

function withSystemDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function resetErrorTables(): void {
  withSystemDb((sqlite) => {
    sqlite.prepare("delete from app_error_hits").run();
    sqlite.prepare("delete from app_errors").run();
    sqlite.prepare("delete from admin_audit where action like 'error.%'").run();
  });
}

function auditRowsFor(errorId: string): Array<{ action: string; target_id: string }> {
  return withSystemDb(
    (sqlite) =>
      sqlite
        .prepare(
          "select action, target_id from admin_audit where target_id = ? order by created_at",
        )
        .all(errorId) as Array<{ action: string; target_id: string }>,
  );
}

test("captures client and server action errors, groups them, resolves and flags regressions", async ({
  page,
}) => {
  test.setTimeout(90_000);
  resetErrorTables();

  await page.goto("/e2e/error-lab");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Error lab", level: 1 })).toBeVisible();

  // Trigger the same client error twice; the beacon groups them by fingerprint.
  for (let index = 0; index < 2; index += 1) {
    const beacon = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/errors") && response.request().method() === "POST",
    );
    await page.getByTestId("e2e-trigger-client-error").click();
    expect((await beacon).status()).toBe(202);
  }

  // Trigger a server action error; instrumentation records it as server_action.
  const actionResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && response.url().includes("/e2e/error-lab"),
    { timeout: 15_000 },
  );
  await page.getByTestId("e2e-trigger-server-action-error").click();
  await actionResponse.catch(() => undefined);

  const clientRow = page
    .getByTestId("admin-error-row")
    .filter({ hasText: "E2E client error boom" });
  const serverRow = page
    .getByTestId("admin-error-row")
    .filter({ hasText: "E2E server action boom" });

  await expect(async () => {
    await page.goto("/admin/errors");
    await waitForHydrated(page);
    await expect(page.getByRole("heading", { name: "Errors", level: 1 })).toBeVisible();
    await expect(clientRow).toBeVisible({ timeout: 2500 });
    await expect(serverRow).toBeVisible({ timeout: 2500 });
  }).toPass({ timeout: 30_000 });

  await expect(clientRow).toHaveCount(1);
  await expect(clientRow.getByTestId("admin-error-count")).toHaveText("2");
  await expect(clientRow.getByTestId("admin-error-source")).toHaveText("Client");
  await expect(serverRow).toHaveCount(1);
  await expect(serverRow.getByTestId("admin-error-count")).toHaveText("1");
  await expect(serverRow.getByTestId("admin-error-source")).toHaveText("Server action");

  // Filters narrow the grouped list.
  await page.getByLabel("Source").selectOption("client");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/source=client/);
  await expect(clientRow).toBeVisible();
  await expect(serverRow).toHaveCount(0);
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(serverRow).toBeVisible();

  // Open the client error detail.
  await clientRow.getByRole("link").click();
  await expect(page).toHaveURL(/\/admin\/errors\/[0-9a-f-]+$/);
  const detailUrl = page.url();
  const errorId = detailUrl.split("/").pop() as string;

  await expect(page.getByTestId("admin-error-message")).toContainText("E2E client error boom");
  await expect(page.getByTestId("admin-error-stack")).toContainText("Route: /e2e/error-lab");
  await expect(page.getByTestId("admin-error-first-seen")).toBeVisible();
  await expect(page.getByTestId("admin-error-last-seen")).toBeVisible();
  await expect(page.getByTestId("admin-error-sparkline")).toBeVisible();
  await expect(page.getByTestId("admin-error-sparked-count")).toHaveText("2");
  const affected = page.getByTestId("admin-error-affected-user").first();
  await expect(affected).toBeVisible();
  await expect(affected).toContainText("***@");
  await expect(affected.getByRole("link")).toHaveAttribute("href", /\/admin\/users\//);

  // Resolve the error; the action is audited.
  await waitForHydrated(page);
  await expect(page.getByTestId("admin-error-status")).toHaveText("Open");
  await page.getByTestId("admin-error-action-resolve").click();
  await expect(page.getByTestId("admin-error-status")).toHaveText("Resolved");
  await expect
    .poll(() => auditRowsFor(errorId).map((row) => row.action))
    .toContain("error.resolve");

  // A resolved error that recurs reopens automatically and shows "regressed".
  await page.goto("/e2e/error-lab");
  await waitForHydrated(page);
  const recur = page.waitForResponse(
    (response) => response.url().endsWith("/api/errors") && response.request().method() === "POST",
  );
  await page.getByTestId("e2e-trigger-client-error").click();
  expect((await recur).status()).toBe(202);

  await page.goto(detailUrl);
  await waitForHydrated(page);
  await expect(page.getByTestId("admin-error-status")).toHaveText("Regressed");
  await expect(page.getByTestId("admin-error-regressed")).toContainText("Regressed");
  await expect(page.getByTestId("admin-error-count")).toHaveText("3");
});
