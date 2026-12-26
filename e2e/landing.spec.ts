import path from "node:path";
import Database from "better-sqlite3";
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

const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : path
      .resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db")
      .replace(/\.db$/i, ".system.db");

function withSystemDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function setSignupOverride(mode: "allowlist" | null): void {
  withSystemDb((sqlite) => {
    if (mode === null) {
      sqlite.prepare("delete from system_settings where key = 'admin.signup_policy'").run();
      return;
    }
    sqlite
      .prepare(
        "insert into system_settings (key, value, updated_at) values ('admin.signup_policy', ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
      )
      .run(JSON.stringify({ mode }), Date.now());
  });
}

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

  test("hero lines clip up, the countdown ticks and the primary CTA presses and follows a fine pointer", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForHydrated(page);

    await expect(page.locator("[data-hero-line]")).toHaveCount(3);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "One year. Every day a level.",
    );
    await expect
      .poll(() =>
        page
          .locator("[data-hero-line-inner]")
          .first()
          .evaluate((el) => getComputedStyle(el).animationName),
      )
      .toBe("landing-line-in");
    await expect
      .poll(() =>
        page
          .locator("[data-nav-mark] rect")
          .first()
          .evaluate((el) => getComputedStyle(el).animationName),
      )
      .toBe("landing-nav-step");

    const countdown = page.getByTestId("hero-countdown");
    await expect(countdown).toContainText(/Starts in \d+ days|Day \d+ of 365/);
    await expect(page.locator("[data-rolling-digit]").first()).toBeVisible();

    await expect(page.locator(".chapter-numeral-outline")).toHaveText([
      "01",
      "02",
      "03",
      "04",
      "05",
      "06",
    ]);

    const cta = page.getByTestId("landing-primary-cta");
    const magnetic = page.locator('[data-magnetic]:has([data-testid="landing-primary-cta"])');
    const box = await cta.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width - 4, box!.y + box!.height / 2);
    await expect
      .poll(() => magnetic.evaluate((el) => getComputedStyle(el).transform))
      .not.toBe("none");

    await page.mouse.down();
    await expect
      .poll(() => cta.evaluate((el) => getComputedStyle(el).transform))
      .toContain("matrix(0.98");
    await page.mouse.move(4, 4);
    await page.mouse.up();
    await expect
      .poll(() => magnetic.evaluate((el) => getComputedStyle(el).transform))
      .toBe("none");
    await expect(page).toHaveURL(/\/$/);
  });

  test("section heads wipe in, trust hairlines draw and the footer wordmark rises on scroll", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForHydrated(page);

    for (const id of [
      "how-it-works-title",
      "features-title",
      "hunter-title",
      "agent-title",
      "trust-title",
      "faq-title",
      "cta-title",
    ]) {
      await page.evaluate((target) => {
        document.getElementById(target)?.scrollIntoView({ block: "center" });
      }, id);
      await expect(page.locator(`#${id}`)).toHaveAttribute("data-reveal-head", "seen");
    }

    const rows = page.locator("[data-trust-row]");
    for (let index = 0; index < (await rows.count()); index += 1) {
      await rows.nth(index).scrollIntoViewIfNeeded();
      await expect(
        rows.nth(index).locator("[data-trust-hairline]").first(),
      ).toHaveAttribute("data-trust-state", "seen");
    }

    await page.locator("[data-footer-word]").scrollIntoViewIfNeeded();
    await expect(page.locator("[data-footer-letter]").first()).toHaveAttribute(
      "data-footer-letter-state",
      "seen",
    );
    await expect(page.locator("[data-footer-mark]")).toHaveAttribute(
      "data-footer-mark-state",
      "seen",
    );
    await expect(page.locator("[data-footer-mark] rect")).toHaveCount(3);
  });

  test("FAQ is keyboard operable, animates grid rows and keeps one answer open", async ({ page }) => {
    await page.goto("/");
    await waitForHydrated(page);
    await page.locator("#faq").scrollIntoViewIfNeeded();

    const items = page.locator("#faq details");
    const first = items.nth(0);
    const second = items.nth(1);

    await first.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(first).toHaveAttribute("open", "");
    await expect(first.getByText("No. Lifevels gives every account")).toBeVisible();
    await expect
      .poll(() => first.locator("[id^=faq-panel]").evaluate((el) => getComputedStyle(el).opacity))
      .toBe("1");
    await expect
      .poll(() =>
        first.locator("summary svg").evaluate((el) => getComputedStyle(el).transform),
      )
      .not.toBe("none");

    await second.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(second).toHaveAttribute("open", "");
    await expect(first).not.toHaveAttribute("open", "");
    await expect(items.nth(2)).not.toHaveAttribute("open", "");
    const panelStyle = await second
      .locator("[id^=faq-panel]")
      .evaluate((el) => getComputedStyle(el).transitionProperty);
    expect(panelStyle).toContain("grid-template-rows");
    expect(panelStyle).toContain("opacity");

    await page.keyboard.press("Space");
    await expect(second).not.toHaveAttribute("open", "");
  });

  test("theme toggle uses a circular View Transition from the button", async ({ page }) => {
    await page.goto("/");
    await waitForHydrated(page);
    await page.evaluate(() => {
      const doc = document as Document & {
        startViewTransition?: (cb: () => void | Promise<void>) => unknown;
      };
      const original = doc.startViewTransition?.bind(doc);
      (window as unknown as { __landingVt: number }).__landingVt = 0;
      if (original) {
        doc.startViewTransition = (cb) => {
          (window as unknown as { __landingVt: number }).__landingVt += 1;
          return original(cb);
        };
      }
    });

    const header = page.getByRole("banner");
    await header.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
      .toBe(true);
    expect(
      await page.evaluate(() => (window as unknown as { __landingVt: number }).__landingVt),
    ).toBe(1);
    const vtX = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--vt-x"),
    );
    expect(vtX.trim()).toMatch(/^\d+px$/);

    await header.getByRole("button", { name: "Switch to light mode" }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
      .toBe(false);
  });

  test("reduced motion shows final states and the toys still work instantly", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await waitForHydrated(page);

    await expect(page.locator("[data-hero-line-inner]").first()).toHaveCSS("animation-name", "none");
    await expect(page.locator("[data-nav-mark] rect").first()).toHaveCSS("animation-name", "none");
    expect(await page.evaluate(() => document.documentElement.classList.contains("lenis"))).toBe(
      false,
    );
    await expect(page.locator("[data-reveal-head]")).toHaveCount(0);
    await expect(page.locator("[data-trust-state]")).toHaveCount(0);
    await expect(page.locator("[data-footer-letter-state]")).toHaveCount(0);
    await expect(page.locator("[data-footer-mark-state]")).toHaveCount(0);
    await expect(page.locator("[data-footer-letter]").first()).toHaveCSS("opacity", "1");

    await page.locator("#faq").scrollIntoViewIfNeeded();
    const first = page.locator("#faq details").first();
    await first.locator("summary").click();
    await expect(first).toHaveAttribute("open", "");
    await expect
      .poll(() =>
        first.locator("[id^=faq-panel]").evaluate((el) => getComputedStyle(el).opacity),
      )
      .toBe("1");

    await page.locator("#waitlist").scrollIntoViewIfNeeded();
    await expect(page.locator("[data-level-stair] svg")).toBeVisible();
    const read = page.getByTestId("level-stair-read");
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("waitlist:progress", { detail: { rank: 1 } })),
    );
    await expect(read).toHaveText("Rank D");
    await page.evaluate(() => window.dispatchEvent(new Event("waitlist:success")));
    await expect(read).toHaveText("Rank S");

    await page.evaluate(() => {
      const doc = document as Document & {
        startViewTransition?: (cb: () => void | Promise<void>) => unknown;
      };
      const original = doc.startViewTransition?.bind(doc);
      (window as unknown as { __landingVt: number }).__landingVt = 0;
      if (original) {
        doc.startViewTransition = (cb) => {
          (window as unknown as { __landingVt: number }).__landingVt += 1;
          return original(cb);
        };
      }
    });
    await page.getByRole("banner").getByRole("button", { name: "Switch to dark mode" }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
      .toBe(true);
    expect(
      await page.evaluate(() => (window as unknown as { __landingVt: number }).__landingVt),
    ).toBe(0);
  });

  test("the stair climbs with a valid-looking email and waitlist success reaches S", async ({
    page,
  }) => {
    const email = `tanush.e2e.${Date.now()}@example.com`;
    setSignupOverride("allowlist");
    try {
      await page.goto("/");
      await waitForHydrated(page);
      await expect(page.getByTestId("waitlist-form")).toBeVisible();
      await page.locator("#waitlist").scrollIntoViewIfNeeded();
      await expect(page.locator("[data-level-stair] svg")).toBeVisible();
      const read = page.getByTestId("level-stair-read");
      const input = page.getByLabel("Email");

      await input.fill("t");
      await expect(read).toHaveText("Rank D");
      await input.fill("tanush@example");
      await expect(read).toHaveText("Rank C");
      await input.fill("tanush@example.");
      await expect(read).toHaveText("Rank B");
      await input.fill(email);
      await expect(read).toHaveText("Rank A");

      await page.evaluate(() => {
        const store = window as unknown as { __landingWaitlist: number };
        store.__landingWaitlist = 0;
        window.addEventListener("waitlist:success", () => {
          store.__landingWaitlist += 1;
        });
      });
      await page.getByTestId("waitlist-submit").click();
      await expect(page.getByTestId("waitlist-success")).toBeVisible();
      await expect(read).toHaveText("Rank S");
      await expect
        .poll(
          () =>
            page.evaluate(
              () => (window as unknown as { __landingWaitlist: number }).__landingWaitlist,
            ),
        )
        .toBe(1);
    } finally {
      setSignupOverride(null);
      withSystemDb((sqlite) => {
        sqlite.prepare("delete from waitlist where email = ?").run(email.toLowerCase());
      });
    }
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
