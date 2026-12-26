import * as React from "react";
import Link from "next/link";
import { Bricolage_Grotesque } from "next/font/google";
import { BrandMark } from "@/components/lifeos/brand";
import { ThemeToggle } from "@/components/lifeos/theme-toggle";
import { Button } from "@/components/ui/button";
import { getPublicSignupMode } from "@/server/system/public-signup";
import {
  Magnetic,
  SmoothScroll,
  ThemeViewTransition,
} from "@/components/marketing/chrome-motion";
import "./marketing.css";

const CHROME_CSS = `
/* Hallmark · lane C chrome: hero lines, chapter numerals, trust hairlines, FAQ and theme reveal */
[data-hero-line] { display: block; overflow: hidden; padding-bottom: 0.22em; margin-bottom: -0.22em; }
[data-hero-line-inner] { display: block; animation: landing-line-in 700ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
[data-hero-line="1"] [data-hero-line-inner] { animation-delay: 80ms; }
[data-hero-line="2"] [data-hero-line-inner] { animation-delay: 160ms; }
@keyframes landing-line-in { from { transform: translateY(115%); } to { transform: translateY(0); } }

[data-reveal-head="pending"] { clip-path: inset(0 100% 0 0); }
[data-reveal-head="seen"] { animation: landing-head-wipe 400ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
@keyframes landing-head-wipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }

[data-trust-hairline] { transform-origin: left center; }
[data-trust-state="pending"] { transform: scaleX(0); }
[data-trust-state="seen"] { animation: landing-hairline-draw 400ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
@keyframes landing-hairline-draw { from { transform: scaleX(0); } to { transform: scaleX(1); } }

[data-marketing-root] button:not(:disabled):active,
[data-marketing-root] a[data-slot="button"]:active { animation: landing-press 150ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
@keyframes landing-press { from { transform: scale(1); } to { transform: scale(0.98); } }

.landing-link { position: relative; text-decoration: none; }
.landing-link::after { content: ""; position: absolute; left: 0; right: 0; bottom: -0.15em; height: 1px; background: currentColor; transform: scaleX(0); transform-origin: left center; transition: transform 240ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)); }
.landing-link:hover::after, .landing-link:focus-visible::after { transform: scaleX(1); }
.landing-link--nav::after { bottom: 0.55rem; }

[data-nav-mark] rect { transform-box: fill-box; transform-origin: center bottom; animation: landing-nav-step 400ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
[data-nav-mark] rect:nth-child(1) { animation-delay: 0ms; }
[data-nav-mark] rect:nth-child(2) { animation-delay: 80ms; }
[data-nav-mark] rect:nth-child(3) { animation-delay: 160ms; }
@keyframes landing-nav-step { from { transform: translateY(4px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

[data-footer-letter] { display: inline-block; }
[data-footer-letter-state="pending"] { transform: translateY(70%); opacity: 0; }
[data-footer-letter-state="seen"] { animation: landing-footer-letter 700ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
@keyframes landing-footer-letter { from { transform: translateY(70%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
[data-footer-mark] { display: inline-flex; }
[data-footer-mark] rect { transform-box: fill-box; }
[data-footer-mark-state="pending"] rect { clip-path: inset(100% 0 0 0); }
[data-footer-mark-state="seen"] rect { animation: landing-mark-draw 400ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
[data-footer-mark-state="seen"] rect:nth-child(1) { animation-delay: 300ms; }
[data-footer-mark-state="seen"] rect:nth-child(2) { animation-delay: 380ms; }
[data-footer-mark-state="seen"] rect:nth-child(3) { animation-delay: 460ms; }
@keyframes landing-mark-draw { from { clip-path: inset(100% 0 0 0); } to { clip-path: inset(0 0 0 0); } }

.landing-digit-roll { animation: landing-digit-roll 400ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
@keyframes landing-digit-roll { from { transform: translateY(70%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

.chapter-numeral { right: max(1.25rem, calc((100vw - 1280px) / 2 + 2.5rem)); width: 1.12em; }
.chapter-numeral-outline { color: transparent; -webkit-text-stroke: 1px var(--border); }
.chapter-numeral-fill { color: var(--text); }

html.theme-vt::view-transition-old(root) { animation: none; }
html.theme-vt::view-transition-new(root) { animation: landing-theme-reveal 400ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
@keyframes landing-theme-reveal { from { clip-path: circle(0px at var(--vt-x, 50%) var(--vt-y, 50%)); } to { clip-path: circle(var(--vt-r, 150vmax) at var(--vt-x, 50%) var(--vt-y, 50%)); } }

html.lenis, html.lenis body { height: auto; }
.lenis.lenis-stopped { overflow: clip; }
.lenis [data-lenis-prevent] { overscroll-behavior: contain; }
.lenis.lenis-smooth iframe { pointer-events: none; }
main section[id] { scroll-margin-top: 5rem; }

@media (prefers-reduced-motion: reduce) {
  [data-hero-line-inner],
  [data-reveal-head="seen"],
  [data-trust-state="seen"],
  [data-nav-mark] rect,
  [data-footer-letter-state="seen"],
  [data-footer-mark-state="seen"] rect,
  [data-marketing-root] button:not(:disabled):active,
  [data-marketing-root] a[data-slot="button"]:active,
  .landing-digit-roll { animation: none; }
  [data-reveal-head="pending"] { clip-path: none; }
  [data-trust-state="pending"] { transform: none; }
  [data-footer-letter-state="pending"] { transform: none; opacity: 1; }
  [data-footer-mark-state="pending"] rect { clip-path: none; }
  .chapter-numeral { transform: none !important; }
  .chapter-numeral-fill { clip-path: inset(0% 0% 0% 0%) !important; }
  .landing-link::after { transition: none; }
  html.theme-vt::view-transition-old(root),
  html.theme-vt::view-transition-new(root) { animation: none; }
}
`;

export const dynamic = "force-dynamic";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});

const NAV_LINKS = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#features", label: "Modules" },
  { href: "/#trust", label: "Trust" },
  { href: "/#faq", label: "FAQ" },
] as const;

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const signupMode = await getPublicSignupMode();
  const openSignup = signupMode === "open";
  const primaryHref = openSignup ? "/signup" : "/#waitlist";
  const primaryLabel = openSignup ? "Create account" : "Join the waitlist";

  return (
    <div
      data-marketing-root
      className={`${bricolage.variable} flex min-h-dvh flex-col bg-bg font-sans text-text`}
    >
      <style dangerouslySetInnerHTML={{ __html: CHROME_CSS }} />
      <SmoothScroll />
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:h-11 focus:items-center focus:rounded-md focus:border focus:border-border focus:bg-bg focus:px-4 focus:text-[13px] focus:font-medium focus:text-text"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 bg-bg">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-3 px-5 sm:px-8 lg:px-10">
          <Link
            href="/"
            className="flex h-11 shrink-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span data-nav-mark className="inline-flex">
              <BrandMark />
            </span>
            <span className="inline-block w-[65px] whitespace-nowrap font-marketing text-[20px] font-bold lowercase leading-none tracking-[-0.03em] text-text">
              lifevels
            </span>
          </Link>
          <nav aria-label="Sections" className="ml-8 hidden items-center gap-6 lg:flex">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="landing-link landing-link--nav inline-flex h-11 items-center text-[13px] text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <ThemeViewTransition>
              <ThemeToggle className="hidden sm:flex" />
            </ThemeViewTransition>
            <Link
              href="/login"
              className="landing-link landing-link--nav inline-flex h-11 items-center rounded-md px-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-3"
            >
              Sign in
            </Link>
            <Magnetic>
              <Button asChild size="lg" className="px-4">
                <Link href={primaryHref} data-testid="header-primary-cta">
                  {primaryLabel}
                </Link>
              </Button>
            </Magnetic>
          </div>
        </div>
      </header>

      <div id="content" className="flex-1">
        {children}
      </div>

      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 sm:px-8 lg:px-10 lg:py-24">
          <div className="flex flex-col gap-10 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <Link
                href="/"
                aria-label="lifevels"
                className="inline-block max-w-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  data-footer-word
                  className="inline-flex items-end gap-[0.06em] font-marketing text-[clamp(3.5rem,11vw,7rem)] font-bold lowercase leading-[0.82] tracking-[-0.03em] text-text"
                >
                  <span aria-hidden="true" className="inline-flex">
                    {Array.from("lifevels").map((letter, index) => (
                      <span
                        key={`${letter}-${index}`}
                        data-footer-letter
                        className="inline-block"
                        style={{ animationDelay: `${index * 55}ms` }}
                      >
                        {letter}
                      </span>
                    ))}
                  </span>
                  <span
                    data-footer-mark
                    aria-hidden="true"
                    className="inline-flex items-center self-end pb-[0.04em]"
                  >
                    <BrandMark className="h-[0.52em] w-[0.52em]" />
                  </span>
                </span>
              </Link>
              <p className="mt-5 max-w-[44ch] text-[16px] leading-relaxed text-text-muted">
                A private year planner: goals, habits, money in ₹, journal and a gym log that
                levels you up.
              </p>
            </div>
            <nav aria-label="Footer" className="shrink-0">
              <ul className="flex flex-col text-[13px] md:items-end">
                <li>
                  <Link
                    href="/privacy"
                    className="landing-link landing-link--nav inline-flex h-11 items-center text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Privacy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms"
                    className="landing-link landing-link--nav inline-flex h-11 items-center text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Terms
                  </Link>
                </li>
                <li>
                  <a
                    href="mailto:hello@lifevels.cloud"
                    className="landing-link landing-link--nav inline-flex h-11 items-center text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    hello@lifevels.cloud
                  </a>
                </li>
              </ul>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
