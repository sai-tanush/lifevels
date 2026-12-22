import { test, expect, type Page } from "@playwright/test";
import {
  isMobilePage,
  resetGymPrs,
  resetTodayGymProgress,
  uniqueName,
} from "./helpers";

async function readGymTotalXp(page: Page): Promise<number> {
  const xpLine = page.getByText(/total XP/i).first();
  await expect(xpLine).toBeVisible();
  const text = await xpLine.innerText();
  const match = /([\d,]+)\s+total XP/i.exec(text);
  return Number((match?.[1] ?? "0").replace(/,/g, ""));
}

test("first-run awakening can be skipped and hunter name can be set", async ({ page }) => {
  test.skip(isMobilePage(page), "Desktop-only: first-run state is consumed by the desktop project");
  await page.goto("/gym");
  const overlay = page.getByRole("dialog", { name: "Hunter System awakening" });
  await expect(overlay).toBeVisible();
  await overlay.getByRole("button", { name: "Skip intro" }).click();
  await expect(overlay).toBeHidden();

  const name = uniqueName("Hunter");
  await page.getByRole("button", { name: "Set your name" }).click();
  await page.getByLabel("Hunter name").fill(name);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
});

test("quest increments update progress and clearing shows rewards", async ({ page }) => {
  resetTodayGymProgress();
  await page.goto("/gym/quest");
  await expect(page.getByRole("heading", { name: "Daily Quest", level: 1 })).toBeVisible();

  const addPush = page.getByRole("button", { name: "Add 10 reps to Push-ups" });
  await expect(addPush).toBeVisible();
  await addPush.click();
  const pushRow = page
    .getByRole("group", { name: "Adjust progress for Push-ups" })
    .locator("xpath=ancestor::li");
  await expect(pushRow).toContainText("10/20");
  await addPush.click();

  const sitUps = page.getByRole("button", { name: "Add 10 reps to Sit-ups" });
  await sitUps.click();
  await sitUps.click();
  const squats = page.getByRole("button", { name: "Add 10 reps to Squats" });
  await squats.click();
  await squats.click();
  const running = page.getByRole("button", { name: "Add 0.5 km to Running" });
  await running.click();
  await running.click();

  const clearOverlay = page.getByRole("dialog", { name: "Daily quest completed" });
  await expect(clearOverlay).toBeVisible();
  await expect(clearOverlay.getByRole("heading", { name: "Quest Cleared" })).toBeVisible();
  await expect(clearOverlay.getByText("+150 XP")).toBeVisible();
  await clearOverlay.press("Escape");
  await expect(clearOverlay).toBeHidden();
  await expect(page.getByText("Rewards", { exact: true })).toBeVisible();
  await expect(page.getByText("+150 XP", { exact: true })).toBeVisible();
});

test("workout from template, add sets, finish summary, XP increase and PR records", async ({
  page,
}) => {
  resetGymPrs();
  await page.goto("/gym");
  const xpBefore = await readGymTotalXp(page);

  await page.goto("/gym/log");
  await page.getByRole("button", { name: "Start Push" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Push-ups" })).toBeVisible();

  // Use a distinct weight per project so each project records a fresh PR against the shared DB.
  const weight = isMobilePage(page) ? "140" : "40";
  await page.locator("#set-reps").fill("10");
  await page.locator("#set-weight").fill(weight);
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(page.getByText(`10 × ${weight} kg`).first()).toBeVisible();

  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Session Summary" })).toBeVisible();
  await expect(page.getByText("Workout Complete").first()).toBeVisible();
  await expect(page.getByText("Personal records").first()).toBeVisible();

  await page.goto("/gym");
  const xpAfter = await readGymTotalXp(page);
  expect(xpAfter).toBeGreaterThan(xpBefore);

  await page.goto("/gym/records");
  await expect(page.getByRole("heading", { name: "Records", level: 1 })).toBeVisible();
  await expect(page.getByText("Push-ups").first()).toBeVisible();
  await expect(page.getByText("Max weight").first()).toBeVisible();
  await expect(page.getByText(`${weight} kg`).first()).toBeVisible();
});

test("opening the gym twice on the same day does not duplicate quests or XP", async ({ page }) => {
  await page.goto("/gym");
  const xpBefore = await readGymTotalXp(page);

  await page.goto("/gym/quest");
  await expect(page.getByRole("heading", { name: "Daily Quest", level: 1 })).toBeVisible();

  await page.goto("/gym");
  const xpAfter = await readGymTotalXp(page);
  expect(xpAfter).toBe(xpBefore);

  await page.reload();
  expect(await readGymTotalXp(page)).toBe(xpBefore);
});

test("allocate stat point and sound/haptics toggles persist", async ({ page }) => {
  await page.goto("/gym");
  const addStr = page.getByRole("button", { name: "Add one stat point to STR" });
  await expect(addStr).toBeEnabled();
  const strStat = addStr.locator("xpath=ancestor::div[@class='status-stat']");
  const before = await strStat.innerText();
  const alreadyAllocated = Number(/\+ (\d+) pts/.exec(before)?.[1] ?? "0");
  await addStr.click();
  await expect(strStat).toContainText(`+ ${alreadyAllocated + 1} pts`);
  await page.reload();
  const reloadedStat = page
    .getByRole("button", { name: "Add one stat point to STR" })
    .locator("xpath=ancestor::div[@class='status-stat']");
  await expect(reloadedStat).toContainText(`+ ${alreadyAllocated + 1} pts`);

  const haptics = page.getByRole("button", { name: "Turn off haptics" });
  const sound = page.getByRole("button", { name: "Mute system sounds" });
  await expect(haptics).toHaveAttribute("aria-pressed", "true");
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await haptics.click();
  await sound.click();
  await expect(page.getByRole("button", { name: "Turn on haptics" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("button", { name: "Unmute system sounds" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  const stored = await page.evaluate(() => ({
    haptics: window.localStorage.getItem("hunter-system-haptics"),
    sound: window.localStorage.getItem("hunter-system-sound"),
  }));
  expect(stored).toEqual({ haptics: "off", sound: "off" });

  await page.reload();
  await expect(page.getByRole("button", { name: "Turn on haptics" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("button", { name: "Unmute system sounds" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});
