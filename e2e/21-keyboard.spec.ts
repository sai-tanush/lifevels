import { test, expect, type Page } from "@playwright/test";
import { createTracker, todayISO, uniqueName, waitForHydrated } from "./helpers";

type FocusInfo = {
  tag: string;
  label: string;
  id: string;
  outlineStyle: string;
  outlineWidth: string;
  boxShadow: string;
};

async function activeInfo(page: Page): Promise<FocusInfo | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return null;
    const style = window.getComputedStyle(el);
    let label = el.getAttribute("aria-label") ?? "";
    if (!label && "labels" in el) {
      const labels = (el as HTMLInputElement).labels;
      if (labels && labels.length > 0) {
        label = Array.from(labels)
          .map((item) => item.textContent ?? "")
          .join(" ");
      }
    }
    if (!label) label = el.getAttribute("placeholder") ?? "";
    if (!label) label = el.textContent ?? "";
    label = label.replace(/\s+/g, " ").trim().slice(0, 100);
    return {
      tag: el.tagName,
      label,
      id: el.id,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      boxShadow: style.boxShadow,
    };
  });
}

async function expectVisibleFocus(page: Page, context: string): Promise<FocusInfo> {
  const info = await activeInfo(page);
  expect(info, `${context}: nothing focused`).not.toBeNull();
  const hasOutline = info!.outlineStyle !== "none" && parseFloat(info!.outlineWidth) > 0;
  const hasShadow = info!.boxShadow !== "none" && info!.boxShadow.trim().length > 0;
  expect(
    hasOutline || hasShadow,
    `${context}: focused ${info!.tag} "${info!.label}" has no visible focus indicator (outline=${info!.outlineStyle} ${info!.outlineWidth}, shadow=${info!.boxShadow})`,
  ).toBe(true);
  return info!;
}

async function tabUntil(
  page: Page,
  predicate: (info: FocusInfo) => boolean,
  context: string,
  maxTabs = 500,
): Promise<FocusInfo> {
  for (let i = 0; i < maxTabs; i += 1) {
    await page.keyboard.press("Tab");
    const info = await activeInfo(page);
    if (info && predicate(info)) return info;
  }
  const last = await activeInfo(page);
  throw new Error(
    `tabUntil (${context}): target not reached in ${maxTabs} tabs; last focus=${JSON.stringify(last)}`,
  );
}

test.describe("keyboard-only login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("login completes with keyboard only and shows focus rings", async ({ page }) => {
    await page.goto("/login");
    await waitForHydrated(page);
    await tabUntil(
      page,
      (info) => info.tag === "BUTTON" && info.label === "Owner password",
      "owner password toggle",
    );
    await expectVisibleFocus(page, "owner password toggle");
    await page.keyboard.press("Enter");

    const password = page.getByLabel("Owner password", { exact: true });
    await expect(password).toBeFocused();
    await expectVisibleFocus(page, "owner password field");

    await page.keyboard.type(process.env.E2E_PASSWORD ?? "e2e");
    await tabUntil(
      page,
      (info) => info.tag === "BUTTON" && info.label === "Sign in with owner password",
      "owner password sign in",
      4,
    );
    const signIn = page.getByRole("button", { name: "Sign in with owner password" });
    await expect(signIn).toBeFocused();
    await expectVisibleFocus(page, "owner password sign in");

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  });
});

test("command palette creates a task with keyboard only", async ({ page }) => {
  const title = uniqueName("Keyboard task");
  await page.goto("/dashboard");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  await page.keyboard.press("Meta+k");
  let dialog = page.getByRole("dialog", { name: "Command menu" });
  await expect(dialog).toBeVisible();
  const search = dialog.getByPlaceholder("Search pages or run a command…");
  await expect(search).toBeFocused();

  await page.keyboard.type("Create task");
  const option = dialog.getByRole("option", { name: /New task/ });
  await expect(option).toHaveAttribute("data-selected", "true");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("dialog", { name: "Command menu" })).toBeVisible();
  const taskInput = dialog.getByLabel("Task");
  await expect(taskInput).toBeFocused();
  await expectVisibleFocus(page, "palette task input");

  await page.keyboard.type(title);
  await tabUntil(
    page,
    (info) => info.tag === "BUTTON" && info.label === "Add task",
    "palette add task",
    8,
  );
  await expectVisibleFocus(page, "palette add task");
  await page.keyboard.press("Enter");

  dialog = page.getByRole("dialog", { name: "Command menu" });
  await expect(dialog).toBeHidden();
  // The dashboard previews only the first four due tasks, so verify on the full list.
  await page.goto("/tasks?view=today");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test("tabbing the daily page checks a habit and adds a win with keyboard only", async ({
  page,
}) => {
  const habitName = uniqueName("Keyboard habit");
  const winText = uniqueName("Keyboard win");
  await createTracker(page, { name: habitName, kind: "Done / yes-no" });

  await page.goto("/daily");
  await expect(page).toHaveURL(new RegExp(`/daily/${todayISO()}$`));
  await waitForHydrated(page);

  await tabUntil(
    page,
    (info) => info.tag === "BUTTON" && info.label === "Win",
    "quick add Win button",
  );
  await expectVisibleFocus(page, "daily Win toggle");
  await page.keyboard.press("Enter");

  const winInput = page.getByLabel("Quick add win");
  await page.keyboard.press("Tab");
  await expect(winInput).toBeFocused();
  await expectVisibleFocus(page, "daily win input");
  await page.keyboard.type(winText);

  await tabUntil(
    page,
    (info) => info.tag === "BUTTON" && info.label === "Add",
    "quick add Add button",
    4,
  );
  await expectVisibleFocus(page, "daily add win");
  await page.keyboard.press("Enter");
  await expect(page.getByText(winText, { exact: true })).toBeVisible();

  await tabUntil(
    page,
    (info) => info.label.includes(`Mark ${habitName} done`),
    "habit checkbox",
    900,
  );
  await expectVisibleFocus(page, "habit checkbox");
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("checkbox", { name: `Undo ${habitName} for this day` }),
  ).toHaveAttribute("aria-checked", "true");
});

test("responsive sheet opens, submits and closes with Esc, returning focus to trigger", async ({
  page,
}) => {
  const title = uniqueName("Sheet task");
  await page.goto("/tasks?view=today");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();

  const trigger = page.getByRole("button", { name: "New task" });
  await tabUntil(
    page,
    (info) => info.tag === "BUTTON" && info.label === "New task",
    "New task trigger",
    80,
  );
  await expectVisibleFocus(page, "sheet trigger");
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog", { name: "New task" });
  await expect(dialog).toBeVisible();
  const focusInside = await page.evaluate(() => {
    const el = document.activeElement;
    return Boolean(el && el.closest('[role="dialog"]'));
  });
  expect(focusInside).toBe(true);

  await tabUntil(
    page,
    (info) => info.tag === "INPUT" && info.label.includes("Title"),
    "sheet title input",
    10,
  );
  await expectVisibleFocus(page, "sheet title input");
  await page.keyboard.type(title);

  await tabUntil(
    page,
    (info) => info.tag === "BUTTON" && info.label === "Add task",
    "sheet submit",
    30,
  );
  await expectVisibleFocus(page, "sheet submit");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectVisibleFocus(page, "focus restored to trigger");
  await expect(page.getByText(title, { exact: true })).toBeVisible();

  // Esc closes and returns focus to the trigger as well.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectVisibleFocus(page, "focus restored after Esc");
});

test("finance quick-add focuses via n and saves a transaction with keyboard only", async ({
  page,
}) => {
  const note = uniqueName("Keyboard expense");
  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await waitForHydrated(page);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName ?? ""))
    .not.toBe("INPUT");

  await page.keyboard.press("n");
  const amount = page.getByLabel("Amount (₹)").first();
  await expect(amount).toBeFocused();
  await expectVisibleFocus(page, "finance amount");
  await page.keyboard.type("321");

  await tabUntil(
    page,
    (info) => info.tag === "INPUT" && info.label === "Note",
    "finance note input",
    100,
  );
  await expectVisibleFocus(page, "finance note input");
  await page.keyboard.type(note);

  await tabUntil(
    page,
    (info) => info.tag === "BUTTON" && info.label === "Add expense",
    "finance submit",
    20,
  );
  await expectVisibleFocus(page, "finance submit");
  await page.keyboard.press("Enter");
  await expect(page.getByText(note, { exact: true }).first()).toBeVisible();
});
