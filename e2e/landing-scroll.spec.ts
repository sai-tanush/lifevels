import { expect, test } from "@playwright/test";
import { waitForHydrated } from "./helpers";

test.describe("landing scroll lane", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("hero year grid assembles, sweeps, and works with pointer and keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await waitForHydrated(page);

    const hero = page.locator('[aria-labelledby="hero-title"]');
    const cells = hero.locator("[data-day]");
    await expect(cells).toHaveCount(365);

    const sheet = page.getByTestId("year-sheet");
    await expect(sheet).toHaveAttribute("data-sweep-state", /running|done/);
    await expect(sheet).toHaveAttribute("data-sweep-state", "done", { timeout: 6_000 });

    const tabbableCount = await cells.evaluateAll(
      (elements) => elements.filter((element) => (element as HTMLElement).tabIndex === 0).length,
    );
    expect(tabbableCount).toBe(1);

    const first = hero.locator('[data-day="0"]');
    await first.hover();
    const tooltip = page.getByTestId("year-tooltip");
    await expect(tooltip).toBeVisible({ timeout: 4_000 });
    await expect(tooltip).toContainText("Fri 1 Jan");
    await expect(tooltip).toContainText("Example entry:");

    const before = await first.getAttribute("data-level");
    await first.click();
    const after = await first.getAttribute("data-level");
    expect(Number(after)).toBe((Number(before) + 1) % 4);

    await first.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    const focusedDay = await page.evaluate(
      () => document.activeElement?.getAttribute("data-day") ?? null,
    );
    expect(focusedDay).toBe("8");
    const cell8 = hero.locator('[data-day="8"]');
    await expect(tooltip).toContainText("Sat 9 Jan");
    const beforeKey = await cell8.getAttribute("data-level");
    await page.keyboard.press("Enter");
    const afterKey = await cell8.getAttribute("data-level");
    expect(Number(afterKey)).toBe((Number(beforeKey) + 1) % 4);

    await page.keyboard.press("Escape");
    await expect(tooltip).toHaveCount(0);
  });

  test("hero settles instantly under reduced motion and still cycles levels", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await waitForHydrated(page);

    const sheet = page.getByTestId("year-sheet");
    await expect(sheet).toHaveAttribute("data-sweep-state", "off");
    const animationName = await page
      .locator('[aria-labelledby="hero-title"] [data-day="0"] .year-cell-fill')
      .evaluate((element) => getComputedStyle(element).animationName);
    expect(animationName).toBe("none");

    const first = page.locator('[aria-labelledby="hero-title"] [data-day="0"]');
    const before = await first.getAttribute("data-level");
    await first.focus();
    await page.keyboard.press("Enter");
    const after = await first.getAttribute("data-level");
    expect(Number(after)).toBe((Number(before) + 1) % 4);
    await expect(page.getByTestId("year-tooltip")).toBeVisible();
  });

  test("day to week to year morph scrubs with scroll and reverses, beside a 2px spine", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await waitForHydrated(page);

    const scene = page.getByTestId("dwy-scroll-scene");
    await expect(scene).toBeVisible();
    const stage = page.getByTestId("dwy-stage");
    const spine = page.getByTestId("progress-spine");
    await expect(spine).toBeVisible();
    const spineWidth = await spine.evaluate((element) => element.getBoundingClientRect().width);
    expect(spineWidth).toBeCloseTo(2, 1);

    const scrollToProgress = async (progress: number) => {
      await page.evaluate((value) => {
        const element = document.querySelector(
          '[data-testid="dwy-scroll-scene"]',
        ) as HTMLElement | null;
        if (!element) return;
        const rect = element.getBoundingClientRect();
        const base = rect.top + window.scrollY;
        window.scrollTo(0, base + (rect.height - window.innerHeight) * value);
      }, progress);
      await page.waitForTimeout(160);
    };

    await scrollToProgress(0.16);
    await expect(stage).toHaveAttribute("data-phase", "day");
    const dayTransform = await page
      .locator('[data-shared="day-card"]')
      .evaluate((element) => (element as HTMLElement).style.transform);
    expect(dayTransform).toContain("scale(");

    await scrollToProgress(0.86);
    await expect(stage).toHaveAttribute("data-phase", "year");
    const weekTransform = await page
      .locator('[data-week-index="0"]')
      .evaluate((element) => (element as HTMLElement).style.transform);
    expect(weekTransform).toContain("scale(");

    await scrollToProgress(0.02);
    await expect(stage).toHaveAttribute("data-phase", "day");
    const dayBack = await page
      .locator('[data-shared="day-card"]')
      .evaluate((element) => (element as HTMLElement).style.transform);
    expect(dayBack).not.toBe(dayTransform);
  });

  test("mobile uses a horizontal swipe storyboard without page overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForHydrated(page);

    await expect(page.getByTestId("dwy-scroll-scene")).toHaveCount(0);
    const carousel = page.getByTestId("dwy-carousel");
    await carousel.scrollIntoViewIfNeeded();
    await expect(page.getByTestId("progress-spine")).toBeHidden();

    const before = await carousel.evaluate((element) => element.scrollLeft);
    const width = await carousel.evaluate((element) => element.clientWidth);
    await carousel.evaluate((element, next) => {
      element.scrollLeft = next;
    }, width);
    await page.waitForTimeout(450);
    const after = await carousel.evaluate((element) => element.scrollLeft);
    expect(after).toBeGreaterThan(before + 100);
    await expect(page.locator('[data-dwy-slide="week"]')).toBeInViewport();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("day to week to year shows a static storyboard under reduced motion", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await waitForHydrated(page);

    await expect(page.getByTestId("dwy-scroll-scene")).toHaveCount(0);
    await expect(page.locator('[data-dwy-slide="year"]')).toBeVisible();
    await expect(page.getByTestId("progress-spine")).toBeVisible();
  });
});
