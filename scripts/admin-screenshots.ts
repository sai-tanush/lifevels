import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.ADMIN_SHOTS_BASE_URL ?? "http://127.0.0.1:4860";
const PASSWORD = process.env.APP_PASSWORD ?? "e2e";
const OUT_DIR = path.resolve(
  process.cwd(),
  process.env.ADMIN_SHOTS_DIR ?? "docs/admin/screenshots/final",
);
const MAX_BYTES = 150 * 1024;

const PAGES: Array<{ slug: string; route: string }> = [
  { slug: "overview", route: "/admin" },
  { slug: "users", route: "/admin/users" },
  { slug: "user-detail", route: "/admin/users/demo-meera" },
  { slug: "activity", route: "/admin/activity" },
  { slug: "errors", route: "/admin/errors" },
  { slug: "error-detail", route: "/admin/errors/demo-error-task-title" },
  { slug: "agent-logs", route: "/admin/agent-logs" },
  { slug: "system", route: "/admin/system" },
  { slug: "audit", route: "/admin/audit" },
];

async function settle(
  page: import("@playwright/test").Page,
  theme: "light" | "dark",
): Promise<void> {
  await page
    .waitForFunction(
      (dark) => document.documentElement.classList.contains("dark") === dark,
      theme === "dark",
      { timeout: 10_000 },
    )
    .catch(() => undefined);
  await page
    .evaluate(async () => {
      if (document.fonts?.ready) await document.fonts.ready;
    })
    .catch(() => undefined);
  await page.waitForTimeout(350);
}

async function compress(png: Buffer): Promise<Buffer> {
  for (let quality = 78; quality >= 28; quality -= 6) {
    const webp = await sharp(png).webp({ quality, effort: 6 }).toBuffer();
    if (webp.byteLength <= MAX_BYTES - 8 * 1024) return webp;
  }
  return sharp(png).webp({ quality: 25, effort: 6 }).toBuffer();
}

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const loginContext = await browser.newContext({
      baseURL: BASE_URL,
      viewport: { width: 1280, height: 900 },
    });
    const loginPage = await loginContext.newPage();
    await loginPage.goto("/login", { waitUntil: "networkidle" });
    const toggle = loginPage.getByRole("button", { name: "Owner password" });
    await toggle.click();
    const panel = loginPage.locator("#owner-password-panel");
    await panel.getByLabel("Owner password", { exact: true }).fill(PASSWORD);
    await panel.getByRole("button", { name: "Sign in with owner password" }).click();
    await loginPage.waitForURL(/\/dashboard$/, { timeout: 20_000 });
    const storageState = await loginContext.storageState();
    await loginContext.close();

    for (const theme of ["light", "dark"] as const) {
      for (const width of [1280, 390] as const) {
        const context = await browser.newContext({
          baseURL: BASE_URL,
          viewport: { width, height: width === 1280 ? 900 : 844 },
          reducedMotion: "reduce",
          storageState,
        });
        await context.addInitScript((value) => {
          try {
            window.localStorage.setItem("theme", value);
          } catch {
            // storage unavailable
          }
        }, theme);
        const page = await context.newPage();
        try {
          for (const entry of PAGES) {
            const response = await page.goto(entry.route, {
              waitUntil: "load",
              timeout: 30_000,
            });
            if (response?.status() !== 200) {
              throw new Error(`${entry.route} returned ${response?.status()}`);
            }
            await settle(page, theme);
            const png = await page.screenshot({ fullPage: true, animations: "disabled" });
            const webp = await compress(png);
            if (webp.byteLength >= MAX_BYTES) {
              throw new Error(
                `${entry.slug}-${theme}-${width}.webp is ${webp.byteLength} bytes (must be under 150 KB)`,
              );
            }
            const file = path.join(OUT_DIR, `${entry.slug}-${theme}-${width}.webp`);
            fs.writeFileSync(file, webp);
            console.log(
              `${path.relative(process.cwd(), file)} ${(webp.byteLength / 1024).toFixed(1)} KB`,
            );
          }
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error("Admin screenshots failed:", error);
  process.exitCode = 1;
});
