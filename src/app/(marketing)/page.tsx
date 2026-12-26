import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { WaitlistForm } from "@/components/marketing/waitlist-form";
import { YearSheetFigure } from "@/components/marketing/year-sheet";
import { DayWeekYear } from "@/components/marketing/day-week-year";
import { ModuleIndex } from "@/components/marketing/module-index";
import { HunterGate } from "@/components/marketing/hunter-gate";
import { AgentDemo } from "@/components/marketing/agent-demo";
import { LevelStairFigure } from "@/components/marketing/level-stair-figure";
import { FloatingOpenApp, OpenAppCta } from "@/components/marketing/open-app-cta";
import {
  ChapterSection,
  ChromeMotion,
  FaqList,
  HeroCountdown,
  Magnetic,
} from "@/components/marketing/chrome-motion";
import { getPublicSignupMode } from "@/server/system/public-signup";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

const TRUST_ROWS = [
  {
    title: "Export everything",
    body: "From Settings, Data downloads a JSON snapshot or a zip of per-table CSVs. Exports leave out agent model settings and encrypted API keys.",
  },
  {
    title: "Delete everything",
    body: "Deleting your account starts a 24-hour cooling-off. Sign in again before it ends to cancel; after that the account and its database are removed.",
  },
  {
    title: "Your data is yours",
    body: "Every account gets its own SQLite database file, and queries run only against the signed-in user's tables. Sessions are signed httpOnly cookies, admin tools are separate and audited, and Google Calendar, Gmail and Strava stay off until you connect them.",
  },
  {
    title: "INR first",
    body: "Amounts use Indian rupees with Indian grouping (₹1,25,000), weeks start on Monday, and dates follow your timezone (Asia/Kolkata by default).",
  },
];

const FAQS = [
  {
    question: "Is my data shared with other people?",
    answer:
      "No. Lifevels gives every account its own database file and scopes every query to the signed-in user. Nothing is sold, and the app ships no advertising trackers.",
  },
  {
    question: "How do bank and CAS imports work?",
    answer:
      "Upload a supported bank statement PDF or CSV, or a CAMS/KFintech CAS PDF from Finance → Import. Files are parsed in memory, shown as a preview with categories and duplicate flags, and only written when you confirm. PDF passwords are used once and never stored.",
  },
  {
    question: "Do I need Google to use Lifevels?",
    answer:
      "No. You can sign in with Google or email and password depending on what this server enables. Google Calendar, Gmail bank alerts and Strava are separate optional connections in Settings → Integrations.",
  },
  {
    question: "Does it work on my phone?",
    answer:
      "Yes. Lifevels is an installable PWA: add it to your home screen on laptop or phone, get an offline fallback when the network drops, and opt into push reminders per device.",
  },
  {
    question: "What happens when I delete my account?",
    answer:
      "Deletion is scheduled 24 hours after you confirm, so you can sign back in to cancel it. When the window closes, the account and its per-user database are removed.",
  },
  {
    question: "How is money formatted?",
    answer:
      "Amounts use Indian rupees with Indian digit grouping (₹1,25,000), weeks start on Monday, and dates follow your timezone (Asia/Kolkata by default).",
  },
];

export default async function LandingPage() {
  const signupMode = await getPublicSignupMode();
  const openSignup = signupMode === "open";

  return (
    <main>
      <ChromeMotion />
      <section aria-labelledby="hero-title" className="bg-bg">
        <div className="mx-auto grid w-full max-w-[1280px] min-w-0 gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16 lg:px-10 lg:py-24">
          <div className="min-w-0">
            <h1
              id="hero-title"
              className="min-w-0 max-w-[12ch] break-words font-marketing text-[clamp(2.9rem,6vw,5rem)] font-extrabold leading-[0.93] tracking-[-0.045em] text-text"
            >
              <span data-hero-line="0">
                <span data-hero-line-inner>One year.</span>
              </span>{" "}
              <span data-hero-line="1">
                <span data-hero-line-inner>Every day</span>
              </span>{" "}
              <span data-hero-line="2">
                <span data-hero-line-inner>a level.</span>
              </span>
              <span className="sr-only"> Your year, planned to the rupee and the rep.</span>
            </h1>
            <p className="mt-6 max-w-[42ch] text-pretty text-[16px] leading-relaxed text-text-muted">
              Plan goals, habits, money and training in one calm place, and level up as you go.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <span data-dock-hero-cta className="inline-flex">
                <Magnetic>
                  <OpenAppCta
                    size="lg"
                    className="h-12 px-5 text-[14px]"
                    testId="landing-primary-cta"
                  />
                </Magnetic>
              </span>
              {openSignup ? (
                <Button asChild variant="outline" size="lg" className="h-12 px-5 text-[14px]">
                  <Link href="/signup" data-testid="hero-secondary-cta">
                    Create account
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="outline" size="lg" className="h-12 px-5 text-[14px]">
                  <a href="#waitlist" data-testid="hero-secondary-cta">
                    Join the waitlist
                  </a>
                </Button>
              )}
            </div>
            <HeroCountdown />
          </div>

          <YearSheetFigure />
        </div>
      </section>

      <ChapterSection chapter="01">
        <DayWeekYear />
      </ChapterSection>

      <ChapterSection chapter="02">
        <ModuleIndex />
      </ChapterSection>

      <ChapterSection chapter="03">
        <HunterGate />
      </ChapterSection>

      <ChapterSection chapter="04">
        <AgentDemo />
      </ChapterSection>

      <ChapterSection chapter="05">
      <section id="trust" aria-labelledby="trust-title" className="border-t border-border bg-bg">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 sm:px-8 lg:px-10 lg:py-24">
          <h2
            id="trust-title"
            className="min-w-0 max-w-[15ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
          >
            Your year stays yours.
          </h2>
          <p className="mt-5 max-w-[48ch] text-pretty text-[16px] leading-relaxed text-text-muted">
            Every account gets its own database. Export or delete it whenever you want.
          </p>

          <div className="mt-12">
            {TRUST_ROWS.map((row, index) => (
              <div
                key={row.title}
                data-trust-row
                className="relative grid gap-2 py-6 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] md:gap-8"
              >
                <span
                  aria-hidden="true"
                  data-trust-hairline
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-border"
                />
                <h3 className="font-marketing text-[24px] font-semibold leading-snug tracking-[-0.02em] text-text">
                  {row.title}
                </h3>
                <p className="max-w-[62ch] text-pretty text-[16px] leading-relaxed text-text-muted">
                  {row.body}
                </p>
                {index === TRUST_ROWS.length - 1 ? (
                  <span
                    aria-hidden="true"
                    data-trust-hairline
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-border"
                  />
                ) : null}
              </div>
            ))}
          </div>

          <p className="mt-8 max-w-[62ch] text-[16px] leading-relaxed text-text-muted">
            Read the{" "}
            <Link
              href="/privacy"
              className="landing-link font-medium text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              privacy policy
            </Link>{" "}
            or email{" "}
            <a
              href="mailto:hello@lifevels.cloud"
              className="landing-link font-medium text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              hello@lifevels.cloud
            </a>{" "}
            with a data question.
          </p>
        </div>
      </section>
      </ChapterSection>

      <ChapterSection chapter="06">
      <section id="faq" aria-labelledby="faq-title" className="border-t border-border bg-bg">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 sm:px-8 lg:px-10 lg:py-24">
          <h2
            id="faq-title"
            className="min-w-0 max-w-[16ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
          >
            Questions people ask before signing up.
          </h2>
          <FaqList items={FAQS} />
        </div>
      </section>
      </ChapterSection>

      <section id="waitlist" aria-labelledby="cta-title" className="border-t border-border bg-bg-subtle">
        <div className="mx-auto grid w-full max-w-[1280px] min-w-0 gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-center lg:gap-16 lg:px-10 lg:py-24">
          <div className="min-w-0">
            <h2
              id="cta-title"
              className="min-w-0 max-w-[12ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
            >
              Start 2027 with one place to look.
            </h2>
            <p className="mt-6 max-w-[44ch] text-pretty text-[16px] leading-relaxed text-text-muted">
              Set up your areas and goals once, then let the daily loop carry the year: top three,
              habits, money, gym and journal.
            </p>
            <div className="mt-8 w-full max-w-[420px]">
              <Magnetic>
                <OpenAppCta
                  size="lg"
                  className="h-12 px-5 text-[14px]"
                  testId="final-primary-cta"
                  climbStair
                />
              </Magnetic>
              {openSignup ? (
                <div className="mt-4">
                  <Button asChild variant="outline" size="lg" className="h-11 px-5 text-[14px]">
                    <Link href="/signup" data-testid="final-secondary-cta">
                      Create account
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="mt-6">
                  <p className="text-[13px] font-medium leading-snug text-text">
                    No account yet? Join the waitlist
                  </p>
                  <div className="mt-3">
                    <WaitlistForm />
                  </div>
                  <p className="mt-3 text-[12px] leading-relaxed text-text-muted">
                    Leave your email and we&rsquo;ll add you to the allowlist when an invite opens.
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="w-full min-w-0 lg:justify-self-center">
            <LevelStairFigure />
          </div>
        </div>
      </section>
      <FloatingOpenApp />
    </main>
  );
}
