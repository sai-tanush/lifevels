import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  Bot,
  CalendarDays,
  Database,
  Download,
  Dumbbell,
  Plus,
  Plug,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { WaitlistForm } from "@/components/marketing/waitlist-form";
import { getPublicSignupMode } from "@/server/system/public-signup";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: CalendarDays,
    title: "Planner modules",
    body: "Goals with weekly targets, tasks with priorities, a calendar that includes Google events, a daily page with your top three, habits and trackers, hobbies, learning, body measurements, weekly and monthly reviews, and a journal.",
  },
  {
    icon: Dumbbell,
    title: "Hunter gym log",
    body: "Log workouts, sets and personal records, earn XP, finish daily quests and climb from E to S rank. The gym screens switch to a blue Hunter system theme; the rest of Lifevels stays quiet.",
  },
  {
    icon: Wallet,
    title: "Money in ₹",
    body: "Accounts, transactions, budgets, savings goals and investments, formatted with Indian grouping (₹1,25,000). Import bank statement PDFs or CSV plus CAMS and KFintech CAS files after a preview; re-imports flag duplicates.",
  },
  {
    icon: Plug,
    title: "Integrations",
    body: "Sync Google Calendar events and Strava activities — runs, rides, walks and more become workouts with XP. Optional Gmail bank alerts become transactions for you to confirm or reject.",
  },
  {
    icon: Bot,
    title: "AI agent, on your terms",
    body: "Ask Lifevels to read your day, add tasks, log habits, append journal entries, record expenses or log workouts. By default every change waits for Confirm, Edit or Reject; money actions always ask, and auto-apply is opt-in for only the simple non-money tools you pick. Voice input defaults to on-device transcription in English, Hindi and Hinglish.",
  },
  {
    icon: Smartphone,
    title: "Installable PWA",
    body: "Add Lifevels to your laptop or phone home screen. An offline page covers dropped connections, and push reminders cover the morning quest, habits, the evening journal and an optional check-in.",
  },
];

const STEPS = [
  {
    title: "Create your account",
    body: "Sign up with Google or email. If this server is in allowlist mode, leave your email on the waitlist and sign in once your address is added.",
  },
  {
    title: "Onboard once",
    body: "Choose the areas that matter this year — health, career, finance, learning, hobbies, relationships or your own — then set a 2027 theme, up to three yearly goals, trackers and accounts. Use Skip setup if you want to add any of it later from its page or Settings.",
  },
  {
    title: "Run the daily loop",
    body: "Open Today for your top three, habits, wins and journal; log expenses in Finance and train for XP in Gym. Weekly and monthly reviews look back before you plan the next period.",
  },
];

const SCREENSHOTS = [
  {
    src: "/landing/dashboard-light.png",
    alt: "Lifevels dashboard in light mode showing today's tasks, habits, gym level, monthly savings and year progress.",
    caption: "Dashboard — today's plan, habits, gym level, money and year progress.",
    width: 1280,
    height: 720,
  },
  {
    src: "/landing/tasks-dark.png",
    alt: "Lifevels Tasks page in dark mode with a scheduled task and priority label.",
    caption: "Tasks — upcoming work with priorities and areas.",
    width: 1100,
    height: 760,
  },
  {
    src: "/landing/onboarding-areas-dark.png",
    alt: "Lifevels onboarding step asking which areas matter this year, with selectable areas and an add-your-own field.",
    caption: "Onboarding — pick the areas that matter this year.",
    width: 1100,
    height: 760,
  },
  {
    src: "/landing/data-export-dark.png",
    alt: "Lifevels Data and backups settings page with Download JSON and Download CSV buttons.",
    caption: "Data & backups — export a JSON snapshot or per-table CSV zip.",
    width: 1100,
    height: 760,
  },
];

const TRUST_POINTS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Database,
    title: "One database per account",
    body: "Every user gets a separate SQLite database file. Queries run against the signed-in user's database only, so no one else's rows share your tables.",
  },
  {
    icon: Download,
    title: "Export whenever you want",
    body: "Settings → Data downloads a JSON snapshot or a zip of per-table CSVs. Exports leave out agent model settings and encrypted API keys.",
  },
  {
    icon: Trash2,
    title: "Delete on your terms",
    body: "Deleting your account starts a 24-hour cooling-off. Sign in again before it ends to cancel; after that the account and its database are removed.",
  },
  {
    icon: ShieldCheck,
    title: "Private by default",
    body: "Sessions are signed httpOnly cookies and admin tools are separate and audited. Google Calendar, Gmail and Strava stay off until you connect them.",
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

function SectionHeading({
  id,
  overline,
  title,
  description,
}: {
  id: string;
  overline: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="max-w-[720px]">
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-text-muted">
        {overline}
      </p>
      <h2
        id={id}
        className="mt-2 text-balance text-[20px] font-semibold leading-snug tracking-[-0.02em] text-text"
      >
        {title}
      </h2>
      {description ? (
        <p className="mt-2 text-pretty text-[14px] leading-relaxed text-text-muted">
          {description}
        </p>
      ) : null}
    </div>
  );
}

export default async function LandingPage() {
  const signupMode = await getPublicSignupMode();
  const openSignup = signupMode === "open";

  return (
    <main>
      <section aria-labelledby="hero-title" className="border-b border-border">
        <div className="mx-auto grid w-full max-w-[1120px] gap-8 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-12 lg:px-12">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-text-muted">
              Life OS for 2027
            </p>
            <h1
              id="hero-title"
              className="mt-3 text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-text"
            >
              Your year, planned to the rupee and the rep.
            </h1>
            <p className="mt-4 max-w-[560px] text-pretty text-[14px] leading-relaxed text-text-muted">
              Lifevels keeps the whole year in one private workspace: annual goals, weekly reviews,
              daily habits, a journal, ₹ budgets with bank and CAS imports, and a gym log with XP,
              quests and ranks. It runs in your browser and installs on your laptop and phone.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {openSignup ? (
                <Button asChild size="lg">
                  <Link href="/signup" data-testid="landing-primary-cta">
                    Create your account
                  </Link>
                </Button>
              ) : (
                <Button asChild size="lg">
                  <a href="#waitlist" data-testid="landing-primary-cta">
                    Join the waitlist
                  </a>
                </Button>
              )}
              <Button asChild variant="outline" size="lg">
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
            <p className="mt-4 text-[12px] leading-relaxed text-text-muted">
              Google Calendar and Strava sync · JSON and CSV export · One database per account.
            </p>
          </div>
          <figure className="min-w-0">
            <div className="overflow-hidden rounded-lg border border-border bg-bg-subtle">
              <Image
                src="/landing/dashboard-light.png"
                alt="Lifevels dashboard in light mode showing today's tasks, habits, gym level, monthly savings in rupees and year progress."
                width={1280}
                height={720}
                priority
                unoptimized
                sizes="(min-width: 1024px) 560px, 100vw"
                className="h-auto w-full"
              />
            </div>
            <figcaption className="mt-2 text-[12px] leading-relaxed text-text-muted">
              Dashboard: today&rsquo;s plan, habits, gym level and money at a glance.
            </figcaption>
          </figure>
        </div>
      </section>

      <section id="features" aria-labelledby="features-title" className="border-b border-border">
        <div className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-6 md:py-16 lg:px-12">
          <SectionHeading
            id="features-title"
            overline="Features"
            title="Everything the year needs, without a dozen tabs."
            description="A calm Notion-style Life OS for most of life, and a blue-panel Hunter system inside the gym module."
          />
          <ul className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <li key={feature.title} className="border-t border-border pt-4">
                  <div className="flex items-center gap-2">
                    <Icon
                      className="h-4 w-4 shrink-0 text-text-muted"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h3 className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-text">
                      {feature.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-pretty text-[13px] leading-relaxed text-text-muted">
                    {feature.body}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section
        id="how-it-works"
        aria-labelledby="how-it-works-title"
        className="border-b border-border"
      >
        <div className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-6 md:py-16 lg:px-12">
          <SectionHeading
            id="how-it-works-title"
            overline="How it works"
            title="From empty account to a daily loop in three steps."
          />
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="border-t border-border pt-4">
                <span className="font-mono text-[12px] tabular-nums text-text-muted">
                  0{index + 1}
                </span>
                <h3 className="mt-2 text-[16px] font-semibold leading-snug tracking-[-0.01em] text-text">
                  {step.title}
                </h3>
                <p className="mt-2 text-pretty text-[13px] leading-relaxed text-text-muted">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section
        id="screenshots"
        aria-labelledby="screenshots-title"
        className="border-b border-border"
      >
        <div className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-6 md:py-16 lg:px-12">
          <SectionHeading
            id="screenshots-title"
            overline="Screenshots"
            title="Real screens from the app."
            description="No mockups: these are the dashboard, tasks, onboarding and data export screens as they ship."
          />
          <div className="mt-8 grid gap-8 md:grid-cols-2">
            {SCREENSHOTS.map((shot) => (
              <figure key={shot.src} className="min-w-0">
                <div className="overflow-hidden rounded-lg border border-border bg-bg-subtle">
                  <Image
                    src={shot.src}
                    alt={shot.alt}
                    width={shot.width}
                    height={shot.height}
                    unoptimized
                    sizes="(min-width: 768px) 520px, 100vw"
                    className="h-auto w-full"
                  />
                </div>
                <figcaption className="mt-2 text-[12px] leading-relaxed text-text-muted">
                  {shot.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section id="trust" aria-labelledby="trust-title" className="border-b border-border">
        <div className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-6 md:py-16 lg:px-12">
          <SectionHeading
            id="trust-title"
            overline="Trust"
            title="Your data lives in your account, not in a shared pool."
            description="Lifevels is built for one person's year at a time, with exports and deletion that do not require an email to support."
          />
          <ul className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
            {TRUST_POINTS.map((point) => {
              const Icon = point.icon;
              return (
                <li key={point.title} className="border-t border-border pt-4">
                  <div className="flex items-center gap-2">
                    <Icon
                      className="h-4 w-4 shrink-0 text-text-muted"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h3 className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-text">
                      {point.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-pretty text-[13px] leading-relaxed text-text-muted">
                    {point.body}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-8 text-[13px] leading-relaxed text-text-muted">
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

      <section id="faq" aria-labelledby="faq-title" className="border-b border-border">
        <div className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-6 md:py-16 lg:px-12">
          <SectionHeading
            id="faq-title"
            overline="FAQ"
            title="Questions people ask before signing up."
          />
          <div className="mt-8 max-w-[760px] border-t border-border">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group border-b border-border">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4 text-[14px] font-medium text-text transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                  <span>{faq.question}</span>
                  <Plus
                    className="h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 ease-out group-open:rotate-45"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </summary>
                <p className="pb-4 pr-8 text-pretty text-[13px] leading-relaxed text-text-muted">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section
        id="waitlist"
        aria-labelledby="cta-title"
        className="border-b border-border bg-bg-subtle"
      >
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-8 px-4 py-12 sm:px-6 md:flex-row md:items-center md:justify-between md:py-16 lg:px-12">
          <div className="max-w-[560px]">
            <h2
              id="cta-title"
              className="text-balance text-[20px] font-semibold leading-snug tracking-[-0.02em] text-text"
            >
              Start 2027 with one place to look.
            </h2>
            <p className="mt-2 text-pretty text-[14px] leading-relaxed text-text-muted">
              Set up your areas and goals once, then let the daily loop carry the year: top three,
              habits, money, gym and journal.
            </p>
          </div>
          <div className="w-full max-w-[420px]">
            {openSignup ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href="/signup">Create your account</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/login">Sign in</Link>
                </Button>
              </div>
            ) : (
              <>
                <WaitlistForm />
                <p className="mt-2 text-[12px] leading-relaxed text-text-muted">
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
