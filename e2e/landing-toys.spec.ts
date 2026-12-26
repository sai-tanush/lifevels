import { expect, test } from "@playwright/test";
import { waitForHydrated } from "./helpers";

type RecordedAnimation = {
  keyframes: unknown;
  options: { delay?: number } | undefined;
};

declare global {
  interface Window {
    __recordedAnims?: RecordedAnimation[];
  }
}

async function recordAnimations(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    window.__recordedAnims = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (
      this: Element,
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
      options?: number | KeyframeAnimationOptions,
    ) {
      window.__recordedAnims?.push({
        keyframes,
        options: typeof options === "object" && options !== null ? options : undefined,
      });
      return original.call(this, keyframes, options);
    };
  });
}

async function recorded(page: import("@playwright/test").Page) {
  return page.evaluate(() => window.__recordedAnims ?? []);
}

function moduleRows(page: import("@playwright/test").Page) {
  return page.locator('#features ul[aria-label="Lifevels modules"] > li > button');
}

test.describe("landing toys", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("modules toy swaps with a clip wipe, pans long screenshots and moves with arrow keys", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForHydrated(page);
    const section = page.locator("#features");
    await section.scrollIntoViewIfNeeded();
    const rows = moduleRows(page);
    await expect(rows).toHaveCount(6);
    const preview = section.getByTestId("module-preview");

    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(preview.locator("img")).toHaveAttribute("alt", /Lifevels dashboard/);

    await recordAnimations(page);
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(preview.locator("img")).toHaveAttribute("alt", /Hunter System gym screen/);
    await expect(preview.locator("img")).toHaveCount(1);
    const swapAnimations = await recorded(page);
    expect(
      swapAnimations.some((entry) => JSON.stringify(entry.keyframes).includes("clipPath")),
    ).toBe(true);
    expect(
      swapAnimations.some((entry) => JSON.stringify(entry.keyframes).includes("scale(1.02)")),
    ).toBe(true);

    await page.evaluate(() => {
      window.__recordedAnims = [];
    });
    await rows.nth(5).click();
    await expect(preview.locator("img")).toHaveAttribute("alt", /dashboard on a phone/);
    await expect
      .poll(async () =>
        (await recorded(page)).some((entry) =>
          JSON.stringify(entry.keyframes).includes("translateY"),
        ),
      )
      .toBe(true);

    await rows.nth(5).focus();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(0)).toBeFocused();
    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(async () =>
        rows
          .nth(0)
          .locator("[data-progress]")
          .evaluate((element) => element.getAnimations()[0]?.playState ?? "none"),
      )
      .toBe("paused");
    await page.keyboard.press("ArrowUp");
    await expect(rows.nth(5)).toBeFocused();
    await expect(rows.nth(5)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Home");
    await expect(rows.nth(0)).toBeFocused();
    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(preview.locator("img")).toHaveAttribute("alt", /Lifevels dashboard/);
  });

  test("modules toy auto-advances every 5 seconds and pauses on hover and off-screen", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await waitForHydrated(page);
    const section = page.locator("#features");
    await section.scrollIntoViewIfNeeded();
    const rows = moduleRows(page);

    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true", { timeout: 7000 });

    await rows.nth(0).hover();
    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(async () =>
        rows
          .nth(0)
          .locator("[data-progress]")
          .evaluate((element) => element.getAnimations()[0]?.playState ?? "none"),
      )
      .toBe("paused");
    await page.waitForTimeout(5600);
    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");

    await page.mouse.move(8, 8);
    await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true", { timeout: 7000 });

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(5600);
    await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
  });

  test("hunter toy reveals the ladder, logs sets, ranks up, announces and resets", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await waitForHydrated(page);
    const section = page.locator("#hunter-system");
    const gate = section.locator("[data-gate]");
    const progress = section.getByRole("progressbar");
    const live = section.getByRole("status");
    const ladder = section.getByRole("img");
    const log = section.getByRole("button", { name: "Log a set" });
    const reset = section.getByRole("button", { name: "Reset" });

    await expect(gate).toHaveAttribute("data-gate", "covered");
    await expect(progress).toHaveAttribute("aria-valuenow", "20");
    await expect(ladder).toHaveAttribute("aria-label", /current rank E/);

    await recordAnimations(page);
    await section.scrollIntoViewIfNeeded();
    await expect(gate).toHaveAttribute("data-gate", "done", { timeout: 4000 });
    await expect
      .poll(async () => {
        const animations = await recorded(page);
        return animations.filter((entry) =>
          JSON.stringify(entry.keyframes).includes("translateY(12px)"),
        ).length;
      })
      .toBe(6);
    const letterDelays = (await recorded(page))
      .filter((entry) => JSON.stringify(entry.keyframes).includes("translateY(12px)"))
      .map((entry) => entry.options?.delay ?? 0);
    expect(letterDelays).toEqual([0, 60, 120, 180, 240, 300]);

    await expect(section.locator('[data-rank="E"]')).toHaveAttribute("data-achieved", "true");
    await expect(section.locator('[data-rank="D"]')).toHaveAttribute("data-achieved", "false");

    await page.evaluate(() => {
      window.__recordedAnims = [];
    });
    await log.focus();
    await page.keyboard.press("Enter");
    await expect(progress).toHaveAttribute("aria-valuenow", "30");
    await expect(live).toHaveText("Rank D");
    await expect(ladder).toHaveAttribute("aria-label", /current rank D/);
    await expect(section.locator('[data-rank="D"]')).toHaveAttribute("data-achieved", "true");
    await expect
      .poll(async () => {
        const animations = await recorded(page);
        return animations.filter((entry) =>
          JSON.stringify(entry.keyframes).includes("scale(1.15)"),
        ).length;
      })
      .toBe(6);
    expect(
      (await recorded(page)).some((entry) =>
        JSON.stringify(entry.keyframes).includes("scale(1.08)"),
      ),
    ).toBe(true);

    for (let index = 0; index < 3; index += 1) await log.click();
    await expect(progress).toHaveAttribute("aria-valuenow", "60");
    await expect(live).toHaveText("Rank C");

    for (let index = 0; index < 2; index += 1) await log.click();
    await expect(progress).toHaveAttribute("aria-valuenow", "80");
    await expect(live).toHaveText("Rank B");

    for (let index = 0; index < 3; index += 1) await log.click();
    await expect(progress).toHaveAttribute("aria-valuenow", "110");
    await expect(live).toHaveText("Rank A");

    for (let index = 0; index < 3; index += 1) await log.click();
    await expect(progress).toHaveAttribute("aria-valuenow", "140");
    await expect(live).toHaveText("You reached S. Open Lifevels");
    await expect(ladder).toHaveAttribute("aria-label", /current rank S/);
    const payoff = section.getByTestId("hunter-open-cta");
    await expect(payoff).toBeVisible();
    await expect(payoff).toHaveText("You reached S. Open Lifevels");
    await expect(payoff).toHaveAttribute("href", "/dashboard");
    await expect(payoff).toHaveCSS("animation-name", "hunter-payoff-in");
    await expect(log).toHaveCount(0);
    await expect(payoff).not.toBeFocused();
    await expect(reset).not.toBeFocused();

    await reset.click();
    await expect(progress).toHaveAttribute("aria-valuenow", "20");
    await expect(live).toHaveText("Rank E");
    await expect(payoff).toHaveCount(0);
    await expect(log).toBeVisible();
    await expect(log).toBeEnabled();
    await expect(section.locator('[data-rank="S"]')).toHaveAttribute("data-achieved", "false");
  });

  test("agent toy types with a caret, confirms, edits, rejects and replays", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await waitForHydrated(page);
    const section = page.locator("#agent");
    await section.scrollIntoViewIfNeeded();
    const walk = section.locator('li[data-action="walk"]');
    const lunch = section.locator('li[data-action="lunch"]');
    const prompt = section.getByText("Log 2 km walk and ₹240 lunch", { exact: true });

    await expect(section.locator("[data-typing-caret]")).toHaveCount(1);
    await expect(prompt).toBeVisible({ timeout: 10000 });
    await expect(section.locator("[data-typing-caret]")).toHaveCount(0);
    await expect(section.getByRole("button", { name: "Confirm" })).toHaveCount(2);
    await expect(walk).toHaveCSS("opacity", "1");
    await expect(lunch).toHaveCSS("opacity", "1");

    await walk.getByRole("button", { name: "Confirm" }).focus();
    await page.keyboard.press("Enter");
    await expect(walk).toHaveAttribute("data-status", "confirmed");
    await expect(walk.getByText("Logged", { exact: true })).toBeVisible();
    await expect(walk.getByText("Confirmed", { exact: true })).toBeVisible();
    await expect(walk.locator('[tabindex="-1"]')).toBeFocused();
    await expect(section.getByText("Walk logged", { exact: true })).toBeVisible();

    await lunch.getByRole("button", { name: "Edit" }).click();
    const editInput = lunch.getByRole("textbox");
    await expect(editInput).toBeVisible();
    await expect(editInput).toBeFocused();
    await expect(editInput).toHaveValue("₹240 for lunch, Food");
    await editInput.fill("₹260 for lunch, Food");
    await editInput.press("Enter");
    await expect(lunch.getByText("₹260 for lunch, Food", { exact: true })).toBeVisible();
    await expect(lunch).toHaveAttribute("data-status", "pending");
    await expect(lunch.getByRole("button", { name: "Edit" })).toBeFocused();

    await lunch.getByRole("button", { name: "Edit" }).click();
    const secondInput = lunch.getByRole("textbox");
    await secondInput.fill("₹999 for lunch, Food");
    await secondInput.press("Escape");
    await expect(lunch.getByText("₹260 for lunch, Food", { exact: true })).toBeVisible();
    await expect(lunch).toHaveAttribute("data-status", "pending");

    await lunch.getByRole("button", { name: "Reject" }).click();
    await expect(lunch).toHaveAttribute("data-status", "rejected");
    await expect(lunch.getByText("Rejected", { exact: true })).toBeVisible();
    await expect(lunch.locator("[data-strike]")).toHaveCount(1);
    await expect(lunch.locator('[tabindex="-1"]')).toBeFocused();

    await section.getByRole("button", { name: "Replay" }).click();
    await expect(walk).toHaveAttribute("data-status", "pending");
    await expect(lunch).toHaveAttribute("data-status", "pending");
    await expect(walk.getByText("2 km, Health", { exact: true })).toBeVisible();
    await expect(lunch.getByText("₹240 for lunch, Food", { exact: true })).toBeVisible();
    await expect(section.getByText("Walk logged", { exact: true })).toHaveCount(0);
    await expect(prompt).toBeVisible({ timeout: 10000 });
    await expect(section.getByRole("button", { name: "Confirm" })).toHaveCount(2);
    await expect(walk).toHaveCSS("opacity", "1", { timeout: 5000 });
  });
});

test.describe("landing toys with reduced motion", () => {
  test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: "reduce" });

  test("modules toy stops autoplay but still swaps on click", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await waitForHydrated(page);
    const section = page.locator("#features");
    await section.scrollIntoViewIfNeeded();
    const rows = moduleRows(page);
    const preview = section.getByTestId("module-preview");

    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(5600);
    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");

    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(preview.locator("img")).toHaveAttribute("alt", /Hunter System gym screen/);
    await page.waitForTimeout(120);
    const animations = await section.evaluate((element) => element.getAnimations({ subtree: true }).length);
    expect(animations).toBe(0);

    await rows.nth(5).click();
    await expect(preview.locator("img")).toHaveAttribute("alt", /dashboard on a phone/);
  });

  test("hunter toy applies rank changes instantly", async ({ page }) => {
    await page.goto("/");
    await waitForHydrated(page);
    const section = page.locator("#hunter-system");
    await section.scrollIntoViewIfNeeded();
    const progress = section.getByRole("progressbar");
    const live = section.getByRole("status");
    const log = section.getByRole("button", { name: "Log a set" });

    await expect(section.locator("[data-gate]")).toHaveAttribute("data-gate", "done");
    await expect(progress).toHaveAttribute("aria-valuenow", "20");
    await log.click();
    await expect(progress).toHaveAttribute("aria-valuenow", "30");
    await expect(live).toHaveText("Rank D");
    await expect(section.locator('[data-rank="D"]')).toHaveAttribute("data-achieved", "true");
    await page.waitForTimeout(120);
    const animations = await section.evaluate((element) => element.getAnimations({ subtree: true }).length);
    expect(animations).toBe(0);
  });

  test("agent toy shows the final state and works instantly", async ({ page }) => {
    await page.goto("/");
    await waitForHydrated(page);
    const section = page.locator("#agent");
    await section.scrollIntoViewIfNeeded();
    const walk = section.locator('li[data-action="walk"]');
    const prompt = section.getByText("Log 2 km walk and ₹240 lunch", { exact: true });

    await expect(prompt).toBeVisible();
    await expect(section.locator("[data-typing-caret]")).toHaveCount(0);
    await expect(walk).toHaveCSS("opacity", "1");

    await walk.getByRole("button", { name: "Confirm" }).click();
    await expect(walk).toHaveAttribute("data-status", "confirmed");
    await expect(walk.getByText("Logged", { exact: true })).toBeVisible();
    await expect(section.getByText("Walk logged", { exact: true })).toBeVisible();

    await section.getByRole("button", { name: "Replay" }).click();
    await expect(walk).toHaveAttribute("data-status", "pending");
    await expect(prompt).toBeVisible();
    await expect(walk.getByRole("button", { name: "Confirm" })).toBeVisible();
  });
});
