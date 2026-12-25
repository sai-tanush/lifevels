import * as React from "react";
import Link from "next/link";
import { BrandMark } from "@/components/lifeos/brand";
import { ThemeToggle } from "@/components/lifeos/theme-toggle";
import { Button } from "@/components/ui/button";
import { getPublicSignupMode } from "@/server/system/public-signup";

export const dynamic = "force-dynamic";

const NAV_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#trust", label: "Trust" },
  { href: "/#faq", label: "FAQ" },
] as const;

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const signupMode = await getPublicSignupMode();
  const openSignup = signupMode === "open";
  const primaryHref = openSignup ? "/signup" : "/#waitlist";
  const primaryLabel = openSignup ? "Create account" : "Join the waitlist";

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:h-11 focus:items-center focus:rounded-md focus:border focus:border-border focus:bg-bg focus:px-4 focus:text-[13px] focus:font-medium focus:text-text"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-bg">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-3 px-4 sm:px-6 lg:px-12">
          <Link
            href="/"
            className="flex h-11 shrink-0 items-center gap-2 rounded-md text-[16px] font-semibold tracking-[-0.02em] text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <BrandMark />
            <span>Lifevels</span>
          </Link>
          <nav aria-label="Sections" className="ml-4 hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex h-9 items-center rounded-md px-3 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <ThemeToggle className="hidden sm:flex" />
            <Link
              href="/login"
              className="inline-flex h-11 items-center rounded-md px-3 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-9"
            >
              Sign in
            </Link>
            <Button asChild size="sm">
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
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6 px-4 py-8 sm:px-6 md:py-12 md:flex-row md:items-start md:justify-between lg:px-12">
          <div className="max-w-[360px]">
            <div className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-text">
              <BrandMark />
              <span>Lifevels</span>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-text-muted">
              A private Life OS for the year: goals, habits, money in ₹, journal and a gym log that
              levels you up.
            </p>
          </div>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap items-center gap-x-8 gap-y-1 text-[13px]">
              <li>
                <Link
                  href="/privacy"
                  className="inline-flex h-11 items-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Privacy
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="inline-flex h-11 items-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Terms
                </Link>
              </li>
              <li>
                <a
                  href="mailto:hello@lifevels.cloud"
                  className="inline-flex h-11 items-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  hello@lifevels.cloud
                </a>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
