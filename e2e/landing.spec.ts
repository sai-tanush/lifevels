import { expect, test } from "@playwright/test";
import { waitForHydrated } from "./helpers";
import { collectAxeFindings, injectAxe, waitForRouteReady } from "../scripts/ui-audit/checks";

test.describe("landing (signed in)", () => {
  test("/ sends a signed-in visitor to the dashboard", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  });
});

test.describe("landing (signed out)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("shows one h1, the sign-in links, primary CTA and footer links", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);

    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(
      page.getByRole("heading", {
        name: "Your year, planned to the rupee and the rep.",
        level: 1,
      }),
    ).toBeVisible();

    await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
    const primaryCta = page.getByTestId("landing-primary-cta");
    await expect(primaryCta).toBeVisible();
    await expect(primaryCta).toHaveAttribute("href", /^(\/signup|#waitlist)$/);

    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    await expect(footer.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    await expect(footer.getByRole("link", { name: "hello@lifevels.cloud" })).toHaveAttribute(
      "href",
      "mailto:hello@lifevels.cloud",
    );
  });

  test("shows the year sheet, module preview swap and scripted agent demo", async ({ page }) => {
    await page.goto("/");

    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toContainText("One year. Every day a level.");
    await expect(page.locator('[aria-labelledby="hero-title"] [data-day]')).toHaveCount(365);
    await expect(page.getByText("Starts 1 Jan 2027")).toBeVisible();

    const hunterRow = page.getByRole("button", { name: /Hunter gym log/ });
    await hunterRow.hover();
    await expect(hunterRow).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("module-preview").locator("img")).toHaveAttribute(
      "alt",
      /Hunter System gym screen/,
    );

    await expect(
      page.getByRole("heading", { name: "Every session becomes XP.", level: 2 }),
    ).toBeVisible();

    const agent = page.locator("#agent");
    await agent.scrollIntoViewIfNeeded();
    await expect(agent.getByText("Log 2 km walk and ₹240 lunch")).toBeVisible();
    await expect(agent.getByRole("button", { name: "Confirm" })).toHaveCount(2);
    await agent.getByRole("button", { name: "Confirm" }).first().click();
    await expect(agent.getByText("Confirmed", { exact: true })).toBeVisible();
  });

  test("FAQ uses native details and opens on click", async ({ page }) => {
    await page.goto("/");
    const firstQuestion = page.getByText("Is my data shared with other people?");
    await expect(firstQuestion).toBeVisible();
    const details = page.locator("#faq details").first();
    await expect(details).not.toHaveAttribute("open", "");
    await details.locator("summary").click();
    await expect(details).toHaveAttribute("open", "");
  });

  test("fits a 360px phone without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("robots.txt, sitemap.xml and the landing page agree on indexing", async ({
    page,
    request,
  }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain("User-Agent");

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain("urlset");

    await page.goto("/");
    const robotsMeta = page.locator('meta[name="robots"]');
    if ((await robotsMeta.count()) > 0) {
      await expect(robotsMeta).toHaveAttribute("content", /noindex/);
      expect(robotsText).toMatch(/Disallow:\s*\/\s*(?:\r?\n|$)/);
      expect(robotsText).not.toContain("Sitemap:");
      expect(xml).not.toContain("/privacy");
      expect(xml).not.toContain("/terms");
    } else {
      expect(robotsText).toContain("Allow: /");
      expect(robotsText).toContain("Sitemap:");
      expect(xml).toContain("/privacy");
      expect(xml).toContain("/terms");
    }
  });

  test("is axe clean in light and dark at 1280 and 390", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await waitForHydrated(page);
    for (const theme of ["light", "dark"] as const) {
      for (const width of [1280, 390] as const) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await page.evaluate((value) => {
          try {
            window.localStorage.setItem("theme", value);
          } catch {
            // storage unavailable
          }
        }, theme);
        await page.goto("/", { waitUntil: "load" });
        await waitForHydrated(page);
        await waitForRouteReady(page, theme);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await injectAxe(page);
        const findings = await collectAxeFindings(page);
        expect(findings, `${theme} @ ${width}px`).toEqual([]);
        if (width === 390) {
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth + 1,
          );
          expect(overflow, `${theme} @ 390px horizontal overflow`).toBe(false);
        }
      }
    }
  });
});
