import { expect, test, type Page } from "@playwright/test";

async function expectHtmlTheme(page: Page, dark: boolean): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
    .toBe(dark);
}

type Box = { x: number; y: number; width: number; height: number };

function expectNoOverlap(a: Box, b: Box): void {
  const horizontalGap = a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5;
  const verticalGap = a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
  expect(horizontalGap || verticalGap).toBe(true);
}

async function expectTopBarFit(page: Page, width: number): Promise<void> {
  const bar = page.locator("header.lifeos-topbar");
  await expect(bar).toBeVisible();
  const toggle = bar.getByRole("button", { name: "Switch to dark mode" });
  const search = bar.getByRole("button", { name: /Search and commands/ });
  const label = bar.getByText("Dashboard", { exact: true });
  await expect(toggle).toBeVisible();
  await expect(search).toBeVisible();
  await expect(label).toBeVisible();

  const [labelBox, toggleBox, searchBox] = await Promise.all([
    label.boundingBox(),
    toggle.boundingBox(),
    search.boundingBox(),
  ]);
  expect(labelBox).not.toBeNull();
  expect(toggleBox).not.toBeNull();
  expect(searchBox).not.toBeNull();
  const boxes = [labelBox!, toggleBox!, searchBox!];

  expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(toggleBox!.x + 0.5);
  expect(toggleBox!.x + toggleBox!.width).toBeLessThanOrEqual(searchBox!.x + 0.5);
  expect(Math.abs(toggleBox!.y - searchBox!.y)).toBeLessThanOrEqual(1);
  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1);
}

test("top bar toggle flips theme, persists across reload and switches back", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  const bar = page.locator("header.lifeos-topbar");
  const toggle = bar.getByRole("button", { name: "Switch to dark mode" });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("title", "Switch to dark mode");

  const search = bar.getByRole("button", { name: /Search and commands/ });
  const [toggleBox, searchBox] = await Promise.all([toggle.boundingBox(), search.boundingBox()]);
  expect(toggleBox).not.toBeNull();
  expect(searchBox).not.toBeNull();
  expect(toggleBox!.x + toggleBox!.width).toBeLessThanOrEqual(searchBox!.x + 0.5);
  await expectHtmlTheme(page, false);

  await toggle.click();
  await expectHtmlTheme(page, true);
  await expect(bar.getByRole("button", { name: "Switch to light mode" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expectHtmlTheme(page, true);
  const lightToggle = page
    .locator("header.lifeos-topbar")
    .getByRole("button", { name: "Switch to light mode" });
  await expect(lightToggle).toBeVisible();
  await lightToggle.click();
  await expectHtmlTheme(page, false);
  await expect(
    page.locator("header.lifeos-topbar").getByRole("button", { name: "Switch to dark mode" }),
  ).toBeVisible();
});

test.describe("mobile top bar", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("top bar buttons are visible and do not overlap", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expectTopBarFit(page, 390);

    await page.setViewportSize({ width: 360, height: 800 });
    await expectTopBarFit(page, 360);
  });
});

test("welcome screen toggle flips theme, persists and stays clear of header content", async ({
  page,
}) => {
  await page.goto("/welcome");
  await expect(page.getByRole("button", { name: "Skip setup" })).toBeVisible();
  const toggle = page.getByRole("button", { name: "Switch to dark mode" });
  await expect(toggle).toBeVisible();
  await expectHtmlTheme(page, false);

  await toggle.click();
  await expectHtmlTheme(page, true);
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();

  await page.reload();
  await expectHtmlTheme(page, true);
  const lightToggle = page.getByRole("button", { name: "Switch to light mode" });
  await expect(lightToggle).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  const [toggleBox, skipBox, progressBox] = await Promise.all([
    lightToggle.boundingBox(),
    page.getByRole("button", { name: "Skip setup" }).boundingBox(),
    page.getByRole("progressbar", { name: /Setup progress/ }).boundingBox(),
  ]);
  expect(toggleBox).not.toBeNull();
  expect(skipBox).not.toBeNull();
  expect(progressBox).not.toBeNull();
  expectNoOverlap(toggleBox!, skipBox!);
  expectNoOverlap(toggleBox!, progressBox!);

  await page.setViewportSize({ width: 1280, height: 900 });
  await lightToggle.click();
  await expectHtmlTheme(page, false);
});

test.describe("login page", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("login toggle flips theme and persists across reload", async ({ page }) => {
    await page.goto("/login");
    const toggle = page.getByRole("button", { name: "Switch to dark mode" });
    await expect(toggle).toBeVisible();
    await expectHtmlTheme(page, false);

    await toggle.click();
    await expectHtmlTheme(page, true);
    await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();

    await page.reload();
    await expectHtmlTheme(page, true);
    const lightToggle = page.getByRole("button", { name: "Switch to light mode" });
    await expect(lightToggle).toBeVisible();
    await lightToggle.click();
    await expectHtmlTheme(page, false);
    await expect(page.getByRole("button", { name: "Switch to dark mode" })).toBeVisible();
  });
});
