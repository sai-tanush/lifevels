import { expect, test } from "@playwright/test";
import { openAgentOptionsMenu, resetAgentState, uniqueName, withE2eDb } from "./helpers";

function seedPendingTask(title: string, count = 1): string[] {
  const stamp = Date.now().toString(36);
  const ids = Array.from(
    { length: count },
    (_, index) => `ui-agent-${stamp}-${Math.random().toString(36).slice(2, 8)}-${index}`,
  );
  withE2eDb((sqlite) => {
    const insert = sqlite.prepare(
      `insert into agent_actions
        (id, source, tool, input_json, preview_json, status, fingerprint, created_at)
       values (?, 'chat', 'add_task', ?, ?, 'proposed', ?, ?)`,
    );
    const now = Date.now();
    const run = sqlite.transaction((rows: string[]) => {
      for (const id of rows) {
        const rowTitle = count === 1 ? title : `${title} ${id}`;
        insert.run(
          id,
          JSON.stringify({ title: rowTitle, dueDate: "today" }),
          JSON.stringify({
            title: `Add task: ${rowTitle}`,
            lines: [`Title: ${rowTitle}`, "Due: Today"],
            risk: "write",
          }),
          id,
          now,
        );
      }
    });
    run(ids);
  });
  return ids;
}

test("floating launcher carries badge counts without crowding the top bar at 1024, 1280 and 1440", async ({
  page,
}) => {
  resetAgentState();
  for (const width of [1024, 1280, 1440] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dashboard");
    const launcher = page.locator("[data-agent-launcher]");
    await expect(launcher).toBeVisible();
    await expect(launcher).toHaveAttribute("aria-label", "Ask Planvell");
    await expect(launcher).toHaveAttribute("title", /Cmd\/Ctrl J/);
    await expect(launcher.getByText("Ask Planvell", { exact: true })).toHaveCount(0);
    const topBar = page.locator("header.lifeos-topbar");
    const search = topBar.getByRole("button", {
      name: /Search and commands/,
    });
    await expect(search).toBeVisible();
    for (const badge of ["1", "12", "99+"] as const) {
      const count = badge === "1" ? 1 : badge === "12" ? 12 : 100;
      const ids = seedPendingTask("Topbar", count);
      try {
        await page.reload();
        await expect(page.getByTestId("agent-pending-badge")).toHaveText(badge);
        const launcherBox = await launcher.boundingBox();
        const searchBox = await search.boundingBox();
        const crumbBox = await topBar.locator('[aria-current="page"]').boundingBox();
        const barBox = await topBar.boundingBox();
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(launcherBox).not.toBeNull();
        expect(searchBox).not.toBeNull();
        expect(barBox).not.toBeNull();
        expect(scrollWidth).toBeLessThanOrEqual(width + 1);
        expect(launcherBox!.width).toBeGreaterThanOrEqual(47);
        expect(launcherBox!.width).toBeLessThanOrEqual(49);
        expect(launcherBox!.height).toBeGreaterThanOrEqual(47);
        expect(launcherBox!.height).toBeLessThanOrEqual(49);
        const launcherRight = launcherBox!.x + launcherBox!.width;
        const launcherBottom = launcherBox!.y + launcherBox!.height;
        expect(launcherRight).toBeLessThanOrEqual(width + 1);
        expect(launcherBottom).toBeLessThanOrEqual(901);
        expect(launcherBox!.y).toBeGreaterThanOrEqual(barBox!.y + barBox!.height);
        const barRight = barBox!.x + barBox!.width;
        const searchRight = searchBox!.x + searchBox!.width;
        expect(barRight).toBeLessThanOrEqual(width + 1);
        expect(searchRight).toBeLessThanOrEqual(barRight + 1);
        if (crumbBox) {
          const crumbRight = crumbBox.x + crumbBox.width;
          expect(crumbRight).toBeLessThanOrEqual(searchBox!.x + 1);
        }
      } finally {
        withE2eDb((sqlite) => {
          const remove = sqlite.prepare("delete from agent_actions where id = ?");
          const run = sqlite.transaction((rows: string[]) => {
            for (const id of rows) remove.run(id);
          });
          run(ids);
        });
      }
    }
  }
});

test("Settings -> Agent has ordered sections, a section list and no overflow at 375", async ({
  page,
}) => {
  resetAgentState({ systemTokens: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/settings/agent");
  await expect(page.getByRole("heading", { name: "Agent access", level: 1 })).toBeVisible();
  const headings = await page.locator("main h2").allTextContents();
  expect(headings).toEqual([
    "Model",
    "Voice",
    "Waiting for you",
    "Apply simple changes without asking",
    "Suggested from your alerts",
    "Access tokens & MCP",
    "Recent agent actions",
  ]);
  const nav = page.getByTestId("agent-section-nav");
  await expect(nav).toBeVisible();
  for (const label of [
    "Model",
    "Voice",
    "Waiting for you",
    "Auto-apply",
    "Suggested from alerts",
    "Access tokens & MCP",
    "Recent actions",
  ]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/settings/agent");
  await expect(page.getByTestId("agent-section-nav")).toBeHidden();
  const mobileNav = page.getByTestId("agent-section-nav-mobile");
  await expect(mobileNav).toBeVisible();
  await mobileNav.getByText("On this page").click();
  await expect(mobileNav.getByRole("link", { name: "Recent actions" })).toBeVisible();
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(fits).toBe(true);

  // Create a token with a long name at 375 and check the once-only step and wrapping.
  const longName = `${uniqueName("Long agent token name")}`.slice(0, 60);
  await page.getByRole("button", { name: "Create token" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(longName);
  const boxes = dialog.getByRole("checkbox");
  const count = await boxes.count();
  for (let index = 0; index < count; index += 1) await boxes.nth(index).check();
  await dialog.getByRole("button", { name: "Create token", exact: true }).click();
  await expect(dialog.getByTestId("agent-token-value")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "I saved it" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(longName, { exact: true })).toBeVisible();
  const stillFits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(stillFits).toBe(true);
  resetAgentState({ systemTokens: true });
});

test("keyboard flow traps focus, restores it on Escape, and the edit sheet fits a small 390 screen", async ({
  page,
}) => {
  resetAgentState();
  const seededTitle = uniqueName("Edit me");
  const ids = seedPendingTask(seededTitle);
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/dashboard");
    const launcher = page.locator("[data-agent-launcher]");
    await launcher.focus();
    await page.keyboard.press("Control+j");
    const panel = page.getByTestId("agent-panel");
    await expect(panel).toBeVisible();
    await expect.poll(() => panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    for (let index = 0; index < 6; index += 1) {
      await page.keyboard.press("Tab");
      expect(await panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(launcher).toBeFocused();

    // At 390 with a keyboard-height viewport, the edit sheet keeps its actions visible.
    await page.setViewportSize({ width: 390, height: 560 });
    await page.goto("/dashboard");
    await page.locator("[data-agent-launcher]").click();
    await expect(panel).toBeVisible();
    const card = panel.getByTestId(`proposal-card-${ids[0]}`);
    await expect(card).toContainText(seededTitle);
    await card.getByRole("button", { name: /^Edit/ }).click();
    const sheet = page.getByRole("dialog", { name: "Edit change" });
    await expect(sheet).toBeVisible();
    const save = sheet.getByRole("button", { name: "Save changes" });
    const cancel = sheet.getByRole("button", { name: "Cancel" });
    await expect(save).toBeVisible();
    for (const button of [save, cancel]) {
      await expect
        .poll(async () => {
          const box = await button.boundingBox();
          return box ? Math.round(box.y + box.height) : 9999;
        })
        .toBeLessThanOrEqual(560);
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
    }
    const updatedTitle = uniqueName("Edited task");
    await sheet.getByLabel("Title").fill(updatedTitle);
    await save.click();
    await expect(sheet).toBeHidden();
    await expect(card).toContainText(updatedTitle);
  } finally {
    withE2eDb((sqlite) => {
      for (const id of ids) sqlite.prepare("delete from agent_actions where id = ?").run(id);
    });
  }
});

test("mobile panel tracks visualViewport resizes so the composer stays above a keyboard", async ({
  page,
}) => {
  resetAgentState();
  await page.addInitScript(() => {
    const real = window.visualViewport;
    if (!real) return;
    const viewport = new EventTarget();
    let keyboard: { height: number; top: number } | null = null;
    const define = (name: string, get: () => unknown) => {
      Object.defineProperty(viewport, name, { get, configurable: true });
    };
    define("height", () => keyboard?.height ?? real.height);
    define("width", () => real.width);
    define("offsetTop", () => keyboard?.top ?? real.offsetTop);
    define("offsetLeft", () => real.offsetLeft);
    define("pageTop", () => real.pageTop);
    define("pageLeft", () => real.pageLeft);
    define("scale", () => real.scale);
    Object.defineProperty(window, "visualViewport", { value: viewport, configurable: true });
    (window as unknown as { __setKeyboard: (height: number) => void }).__setKeyboard = (height) => {
      keyboard = { height, top: 0 };
      viewport.dispatchEvent(new Event("resize"));
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/agent");
  const provider = page.getByLabel("Provider");
  await expect(async () => {
    await provider.selectOption("openai");
    await expect(page.getByLabel("Model", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByLabel("Model", { exact: true }).fill("fake-model");
  await page.getByLabel("API key").fill("sk-e2e-ui-key-1234");
  await page.getByRole("button", { name: "Save model settings" }).click();
  await expect(page.getByTestId("agent-key-status")).toContainText("•••• 1234");

  await page.goto("/dashboard");
  await page.locator("[data-agent-launcher]").click();
  const panel = page.getByTestId("agent-panel");
  await expect(panel).toBeVisible();
  const menu = await openAgentOptionsMenu(page);
  const pause = menu.getByRole("switch", { name: "Pause agent" });
  await expect(pause).toBeVisible();
  await expect(menu.getByText("Pause agent", { exact: true })).toBeVisible();
  await expect(pause).toHaveAttribute("title", "Pause: ask before every change");
  const describedBy = await pause.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  await expect(menu.locator(`#${describedBy}`)).toHaveText("Pause: ask before every change");
  const pauseBox = await pause.boundingBox();
  expect(pauseBox).not.toBeNull();
  expect(pauseBox!.width).toBeGreaterThanOrEqual(43.5);
  expect(pauseBox!.height).toBeGreaterThanOrEqual(43.5);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.evaluate(() => {
    (window as unknown as { __setKeyboard: (height: number) => void }).__setKeyboard(470);
  });
  await expect
    .poll(async () => {
      const box = await panel.boundingBox();
      return box ? Math.round(box.height) : 0;
    })
    .toBeLessThanOrEqual(470);
  const send = panel.getByRole("button", { name: "Send message" });
  const sendBox = await send.boundingBox();
  expect(sendBox).not.toBeNull();
  expect(sendBox!.y + sendBox!.height).toBeLessThanOrEqual(470);
  const inputBox = await panel.getByTestId("agent-input").boundingBox();
  expect(inputBox).not.toBeNull();
  expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(470);
});
