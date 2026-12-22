import { test, expect, type Page } from "@playwright/test";
import { resetTodayGymProgress, withE2eDb } from "./helpers";

async function dismissAwakening(page: Page): Promise<void> {
  const overlay = page.getByRole("dialog", { name: "Hunter System awakening" });
  const shown = await overlay
    .waitFor({ state: "visible", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (shown) {
    await overlay.getByRole("button", { name: "Skip intro" }).click();
    await expect(overlay).toBeHidden();
  }
}

function gymXpTotal(): number {
  return withE2eDb((sqlite) => {
    const row = sqlite
      .prepare("select coalesce(sum(xp), 0) as total from xp_events where module = 'gym'")
      .get() as { total: number };
    return Number(row.total);
  });
}

function readAvailableStatPoints(page: Page): Promise<number> {
  return page.locator(".status-ap").innerText().then((text) => {
    const match = /(\d+)/.exec(text);
    return Number(match?.[1] ?? "0");
  });
}

test("quest increment beyond target clamps to the target", async ({ page }) => {
  resetTodayGymProgress();
  await page.goto("/gym/quest");
  await dismissAwakening(page);
  await expect(page.getByRole("heading", { name: "Daily Quest", level: 1 })).toBeVisible();

  const row = page.locator("li.goal-row").filter({ hasText: "Push-ups" }).first();

  await page.getByRole("button", { name: "Custom amount for Push-ups" }).click();
  const custom = page.getByRole("spinbutton", { name: "Custom amount for Push-ups" });
  await custom.fill("1000");
  await custom.locator("xpath=ancestor::form").getByRole("button", { name: "Add" }).click();

  await expect(row).toContainText("[20/20]");
  await expect(row).not.toContainText("1000");
  await expect(row.getByRole("button", { name: /Add .* to Push-ups/ })).toHaveCount(0);

  await page.reload();
  const rowAfterReload = page.locator("li.goal-row").filter({ hasText: "Push-ups" }).first();
  await expect(rowAfterReload).toContainText("[20/20]");
});

test("quest decrement below zero clamps at zero", async ({ page }) => {
  resetTodayGymProgress();
  await page.goto("/gym/quest");
  await dismissAwakening(page);
  await expect(page.getByRole("heading", { name: "Daily Quest", level: 1 })).toBeVisible();

  const row = page.locator("li.goal-row").filter({ hasText: "Push-ups" }).first();

  await page.getByRole("button", { name: "Add 10 reps to Push-ups" }).click();
  await expect(row).toContainText("[10/20]");

  const decrement = page.getByRole("button", { name: "Decrease Push-ups manual progress by 10" });
  await expect(decrement).toBeEnabled();
  await decrement.click();

  await expect(row).toContainText("[0/20]");
  await expect(row).not.toContainText("[-");
  const decrementAfter = page.getByRole("button", {
    name: /Decrease Push-ups manual progress/,
  });
  await expect(decrementAfter).toBeDisabled();

  await page.reload();
  const rowAfterReload = page.locator("li.goal-row").filter({ hasText: "Push-ups" }).first();
  await expect(rowAfterReload).toContainText("[0/20]");
  await expect(
    page.getByRole("button", { name: /Decrease Push-ups manual progress/ }),
  ).toBeDisabled();
});

test("finishing a workout with zero sets is blocked or awards no XP", async ({ page }) => {
  const xpBefore = gymXpTotal();
  await page.goto("/gym/log");
  await dismissAwakening(page);

  await page.getByRole("button", { name: "Start empty workout" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();

  const alertLocator = page
    .locator('[role="alert"]')
    .filter({ hasText: /set|empty|finish/i })
    .first();
  await expect
    .poll(
      async () => {
        const summaryVisible = await page
          .getByRole("heading", { name: "Session Summary" })
          .isVisible()
          .catch(() => false);
        if (summaryVisible) return "summary";
        const blocked = await alertLocator.isVisible().catch(() => false);
        return blocked ? "blocked" : "waiting";
      },
      { timeout: 15000 },
    )
    .not.toBe("waiting");

  const summaryVisible = await page
    .getByRole("heading", { name: "Session Summary" })
    .isVisible()
    .catch(() => false);
  if (summaryVisible) {
    const value = await page
      .getByText("XP gained", { exact: true })
      .locator("xpath=../span[2]")
      .innerText();
    expect(
      Number(value.replace(/[^\d]/g, "")),
      "finishing an empty workout must not award XP",
    ).toBe(0);
  } else {
    await expect(alertLocator).toBeVisible();
    await expect(alertLocator).toContainText(/set|empty|finish/i);
  }

  expect(gymXpTotal(), "gym XP must not change for a zero-set workout").toBe(xpBefore);

  if (!summaryVisible) {
    // Clean up the still-open zero-set workout so later flows start fresh.
    await page.getByRole("button", { name: "Discard workout" }).click();
    await page.getByRole("button", { name: "Yes, discard" }).click();
    await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();
  }
});

test("allocate stat point is disabled when no points are available", async ({ page }) => {
  const originalRow = withE2eDb(
    (sqlite) =>
      sqlite
        .prepare("select value from settings where key = 'hunter.stat_allocations'")
        .get() as { value: string } | undefined,
  );

  try {
    await page.goto("/gym");
    await dismissAwakening(page);

    for (let i = 0; i < 50; i += 1) {
      const available = await readAvailableStatPoints(page);
      if (available === 0) break;
      const firstEnabled = page
        .locator('button[aria-label^="Add one stat point to"]:not([disabled])')
        .first();
      await expect(firstEnabled).toBeEnabled();
      await firstEnabled.click();
      await expect.poll(() => readAvailableStatPoints(page)).toBe(available - 1);
    }

    await expect.poll(() => readAvailableStatPoints(page)).toBe(0);
    const buttons = page.getByRole("button", {
      name: /^Add one stat point to (STR|AGI|VIT|END)$/,
    });
    await expect(buttons).toHaveCount(4);
    for (let i = 0; i < 4; i += 1) {
      await expect(buttons.nth(i)).toBeDisabled();
      await expect(buttons.nth(i)).toHaveAttribute("title", "No ability points available");
    }
  } finally {
    withE2eDb((sqlite) => {
      if (originalRow) {
        sqlite
          .prepare(
            "insert into settings (key, value, updated_at) values ('hunter.stat_allocations', ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
          )
          .run(originalRow.value, Date.now());
      } else {
        sqlite
          .prepare("delete from settings where key = 'hunter.stat_allocations'")
          .run();
      }
    });
  }
});

test("sound and haptics toggles persist across reload", async ({ page }) => {
  await page.goto("/gym");
  await dismissAwakening(page);

  const hapticsOn = page.getByRole("button", { name: "Turn off haptics" });
  const hapticsOff = page.getByRole("button", { name: "Turn on haptics" });
  const soundOn = page.getByRole("button", { name: "Mute system sounds" });
  const soundOff = page.getByRole("button", { name: "Unmute system sounds" });

  // Start from both on regardless of what the seeded storage holds.
  if ((await hapticsOff.count()) > 0) {
    await hapticsOff.click();
    await expect(hapticsOn).toHaveAttribute("aria-pressed", "true");
  }
  if ((await soundOff.count()) > 0) {
    await soundOff.click();
    await expect(soundOn).toHaveAttribute("aria-pressed", "true");
  }

  await hapticsOn.click();
  await soundOn.click();
  await expect(hapticsOff).toHaveAttribute("aria-pressed", "false");
  await expect(soundOff).toHaveAttribute("aria-pressed", "false");
  expect(
    await page.evaluate(() => ({
      haptics: window.localStorage.getItem("hunter-system-haptics"),
      sound: window.localStorage.getItem("hunter-system-sound"),
    })),
  ).toEqual({ haptics: "off", sound: "off" });

  await page.reload();
  await expect(page.getByRole("button", { name: "Turn on haptics" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("button", { name: "Unmute system sounds" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // Turn them back on, reload and confirm the on pref also persists.
  await page.getByRole("button", { name: "Turn on haptics" }).click();
  await page.getByRole("button", { name: "Unmute system sounds" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Turn off haptics" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Mute system sounds" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("preview params are ignored in the production build", async ({ page }) => {
  await page.goto("/gym?preview=levelup");
  await dismissAwakening(page);
  await expect(page.getByRole("heading", { name: "Status", level: 1 })).toBeAttached();
  await page.waitForTimeout(600);
  await expect(page.getByText("Level Up!", { exact: false })).toHaveCount(0);
  await expect(page.getByText("Tap to continue")).toHaveCount(0);

  await page.goto("/gym?preview=penalty");
  await dismissAwakening(page);
  await expect(page.getByRole("heading", { name: "Status", level: 1 })).toBeAttached();
  await page.waitForTimeout(600);
  await expect(page.getByText("Penalty Zone Active")).toHaveCount(0);
});
