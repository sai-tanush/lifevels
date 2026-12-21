import { test, expect, type Page } from "@playwright/test";

type ManifestIcon = { src: string; sizes?: string; type?: string; purpose?: string };
type Manifest = {
  name?: string;
  short_name?: string;
  display?: string;
  start_url?: string;
  icons?: ManifestIcon[];
};

async function waitForServiceWorkerControl(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1000)),
    ]);
    if (!ready || !ready.active) return false;
    const offlineCached = await caches.match("/offline.html");
    return Boolean(offlineCached) && Boolean(navigator.serviceWorker.controller);
  });
}

test("manifest fields and icons are valid", async ({ page }) => {
  const response = await page.request.get("/manifest.webmanifest");
  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as Manifest;

  expect(manifest.name).toBe("Planvell");
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/dashboard");

  const icons = manifest.icons ?? [];
  for (const size of ["192x192", "512x512"]) {
    const icon = icons.find(
      (item) => item.sizes === size && (!item.purpose || item.purpose.includes("any")),
    );
    expect(icon, `manifest should include a ${size} icon`).toBeTruthy();
    expect(icon!.src).toMatch(/\.png$/);

    const iconResponse = await page.request.get(icon!.src);
    expect(iconResponse.status(), `fetch ${icon!.src}`).toBe(200);
    expect(iconResponse.headers()["content-type"] ?? "").toContain("image/png");
    const bytes = await iconResponse.body();
    expect(bytes.length).toBeGreaterThan(500);
  }
});

test("service worker registers and activates", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  const state = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return null;
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 15000)),
    ]);
    if (!ready) return null;
    return {
      active: Boolean(ready.active),
      scriptURL: ready.active?.scriptURL ?? "",
      scope: ready.scope,
    };
  });
  expect(state, "service worker should register and become ready").not.toBeNull();
  expect(state!.active).toBe(true);
  expect(state!.scriptURL).toContain("/sw.js");
  expect(state!.scope).toContain("/");
});

test("offline navigation shows the offline page and recovers when back online", async ({
  page,
  context,
}) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  await expect.poll(() => waitForServiceWorkerControl(page), { timeout: 25000 }).toBe(true);

  await context.setOffline(true);
  const response = await page.goto("/vision", { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: /You.?re offline/i })).toBeVisible();
  await expect(page.locator("body")).toContainText("can’t reach the server");
  await expect(page.locator("body")).not.toContainText("ERR_INTERNET_DISCONNECTED");

  await context.setOffline(false);
  await page.goto("/vision");
  await expect(page.getByRole("heading", { name: "Vision", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /You.?re offline/i })).toHaveCount(0);
});
