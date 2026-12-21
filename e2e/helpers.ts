import { expect, type Page } from "@playwright/test";

export function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function plannerYear(): number {
  return Math.max(2027, Number(todayISO().slice(0, 4)));
}

export function longDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatDateWithWeekday(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
  }).format(date);
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
  return `${weekday}, ${formatted}`;
}

export async function createTracker(
  page: Page,
  options: {
    name: string;
    kind: "Done / yes-no" | "Count" | "Duration" | "Number";
    unit?: string;
    target?: string;
    period?: "Day" | "Week" | "Month";
  },
): Promise<void> {
  await page.goto("/hobbies");
  await page.getByRole("button", { name: /New tracker|Add a tracker/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(options.name);
  await dialog.getByLabel("Kind").selectOption({ label: options.kind });
  if (options.kind !== "Done / yes-no") {
    if (options.unit) await dialog.getByLabel("Unit").fill(options.unit);
    if (options.target) await dialog.getByLabel("Target").fill(options.target);
    if (options.period) await dialog.getByLabel("Per").selectOption({ label: options.period });
  }
  await dialog.getByRole("button", { name: "Add tracker" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("link", { name: options.name, exact: true })).toBeVisible();
}

export async function expectNoPageErrors(page: Page): Promise<void> {
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("This page could not be found");
}
