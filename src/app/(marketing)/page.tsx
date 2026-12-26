import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WaitlistForm } from "@/components/marketing/waitlist-form";
import { YearSheet } from "@/components/marketing/year-sheet";
import { DayWeekYear } from "@/components/marketing/day-week-year";
import { ModuleIndex } from "@/components/marketing/module-index";
import { HunterGate } from "@/components/marketing/hunter-gate";
import { AgentDemo } from "@/components/marketing/agent-demo";
import { LevelStairFigure } from "@/components/marketing/level-stair-figure";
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
      <section aria-labelledby="hero-title" className="bg-bg">
        <div className="mx-auto grid w-full max-w-[1200px] min-w-0 gap-12 px-5 pb-16 pt-10 sm:px-8 sm:pb-20 sm:pt-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:items-center lg:gap-14 lg:px-10 lg:pb-24 lg:pt-14">
          <div className="min-w-0">
            <h1
              id="hero-title"
              className="min-w-0 max-w-[12ch] break-words font-marketing text-[clamp(2.9rem,6vw,5rem)] font-extrabold leading-[0.93] tracking-[-0.045em] text-text"
            >
              One year. Every day a level.
              <span className="sr-only"> Your year, planned to the rupee and the rep.</span>
            </h1>
            <p className="mt-6 max-w-[42ch] text-pretty text-[17px] leading-relaxed text-text-muted sm:text-[18px]">
              Plan goals, habits, money and training in one calm place, and level up as you go.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {openSignup ? (
                <Button asChild size="lg" className="h-12 px-5 text-[14px]">
                  <Link href="/signup" data-testid="landing-primary-cta">
                    Create your account
                  </Link>
                </Button>
              ) : (
                <Button asChild size="lg" className="h-12 px-5 text-[14px]">
                  <a href="#waitlist" data-testid="landing-primary-cta">
                    Join the waitlist
                  </a>
                </Button>
              )}
              <Button asChild variant="outline" size="lg" className="h-12 px-5 text-[14px]">
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
            <p className="mt-5 text-[13px] leading-relaxed text-text-muted">
              Google Calendar and Strava sync. JSON and CSV export. One database per account.
            </p>
          </div>

          <figure className="min-w-0">
            <div className="flex items-baseline justify-between gap-4">
              <p className="font-marketing text-[clamp(4.25rem,9.5vw,8rem)] font-extrabold leading-[0.8] tracking-[-0.06em] text-text tabular-nums">
                2027
              </p>
              <p className="hidden text-right text-[13px] leading-snug text-text-muted sm:block">
                53 weeks
                <br />
                365 squares
              </p>
            </div>
            <div className="mt-8 sm:mt-10">
              <YearSheet />
            </div>
            <figcaption className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-text-muted">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-[2px] bg-area-blue ring-2 ring-accent ring-offset-2 ring-offset-bg"
              />
              <span>Starts 1 Jan 2027</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <DayWeekYear />

      <ModuleIndex />

      <HunterGate />

      <AgentDemo />

      <section id="trust" aria-labelledby="trust-title" className="bg-bg-subtle">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-8 sm:py-24 lg:px-10 lg:py-28">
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
            {TRUST_ROWS.map((row) => (
              <div
                key={row.title}
                className="grid gap-2 border-t border-border py-6 last:border-b md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] md:gap-8"
              >
                <h3 className="font-marketing text-[22px] font-semibold leading-snug tracking-[-0.02em] text-text">
                  {row.title}
                </h3>
                <p className="max-w-[62ch] text-pretty text-[14px] leading-relaxed text-text-muted">
                  {row.body}
                </p>
              </div>
            ))}
          </div>

          <p className="mt-8 max-w-[62ch] text-[13px] leading-relaxed text-text-muted">
            Read the{" "}
            <Link
              href="/privacy"
              className="font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              privacy policy
            </Link>{" "}
            or email{" "}
            <a
              href="mailto:hello@lifevels.cloud"
              className="font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              hello@lifevels.cloud
            </a>{" "}
            with a data question.
          </p>
        </div>
      </section>

      <section id="faq" aria-labelledby="faq-title" className="bg-bg">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-8 sm:py-24 lg:px-10 lg:py-28">
          <h2
            id="faq-title"
            className="min-w-0 max-w-[16ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
          >
            Questions people ask before signing up.
          </h2>
          <div className="mt-12 max-w-[800px] border-t border-border">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group border-b border-border">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-5 text-[16px] font-medium text-text transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                  <span>{faq.question}</span>
                  <Plus
                    className="h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 ease-out group-open:rotate-45 motion-reduce:transition-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </summary>
                <p className="max-w-[62ch] pb-5 pr-8 text-pretty text-[14px] leading-relaxed text-text-muted">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="waitlist" aria-labelledby="cta-title" className="bg-bg-subtle">
        <div className="mx-auto grid w-full max-w-[1200px] min-w-0 gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-center lg:gap-16 lg:px-10 lg:py-28">
          <div className="min-w-0">
            <h2
              id="cta-title"
              className="min-w-0 max-w-[12ch] break-words font-marketing text-[clamp(2.5rem,5.5vw,4.5rem)] font-extrabold leading-[0.95] tracking-[-0.04em] text-text"
            >
              Start 2027 with one place to look.
            </h2>
            <p className="mt-6 max-w-[44ch] text-pretty text-[16px] leading-relaxed text-text-muted">
              Set up your areas and goals once, then let the daily loop carry the year: top three,
              habits, money, gym and journal.
            </p>
            <div className="mt-10">
              <LevelStairFigure />
            </div>
          </div>
          <div className="w-full min-w-0 lg:max-w-[420px] lg:justify-self-end">
            {openSignup ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className="h-12 px-5 text-[14px]">
                  <Link href="/signup">Create your account</Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="h-12 px-5 text-[14px]">
                  <Link href="/login">Sign in</Link>
                </Button>
              </div>
            ) : (
              <>
                <WaitlistForm />
                <p className="mt-3 text-[12px] leading-relaxed text-text-muted">
                  Leave your email and we&rsquo;ll add you to the allowlist when an invite opens.
                </p>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
