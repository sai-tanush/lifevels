import * as React from "react";
import Link from "next/link";
import { Bricolage_Grotesque } from "next/font/google";
import { BrandMark } from "@/components/lifeos/brand";
import { ThemeToggle } from "@/components/lifeos/theme-toggle";
import { Button } from "@/components/ui/button";
import { getPublicSignupMode } from "@/server/system/public-signup";
import "./marketing.css";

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
      className={`${bricolage.variable} flex min-h-dvh flex-col bg-bg font-sans text-text`}
    >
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
            <BrandMark />
            <span className="font-marketing text-[20px] font-bold lowercase leading-none tracking-[-0.03em] text-text">
              lifevels
            </span>
          </Link>
          <nav aria-label="Sections" className="ml-8 hidden items-center gap-6 lg:flex">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex h-11 items-center text-[13px] text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <ThemeToggle className="hidden sm:flex" />
            <Link
              href="/login"
              className="inline-flex h-11 items-center rounded-md px-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-3"
            >
              Sign in
            </Link>
            <Button asChild size="lg" className="px-4">
              <Link href={primaryHref} data-testid="header-primary-cta">
                {primaryLabel}
              </Link>
            </Button>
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
                className="inline-block max-w-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="font-marketing text-[clamp(3.5rem,11vw,7rem)] font-bold lowercase leading-[0.82] tracking-[-0.03em] text-text">
                  lifevels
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
                    className="inline-flex h-11 items-center text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Privacy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms"
                    className="inline-flex h-11 items-center text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Terms
                  </Link>
                </li>
                <li>
                  <a
                    href="mailto:hello@lifevels.cloud"
                    className="inline-flex h-11 items-center text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
