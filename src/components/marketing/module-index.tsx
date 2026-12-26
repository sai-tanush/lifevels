"use client";

import * as React from "react";
import Image from "next/image";

type ModuleEntry = {
  number: string;
  title: string;
  body: string;
  image: {
    src: string;
    alt: string;
    caption: string;
    width: number;
    height: number;
  };
};

const MODULES: ModuleEntry[] = [
  {
    number: "01",
    title: "Planner modules",
    body: "Goals with weekly targets, tasks with priorities, a calendar with Google events, a daily page with your top three, habits, hobbies, learning, body measurements, reviews and a journal.",
    image: {
      src: "/landing/dashboard-light.png",
      alt: "Lifevels dashboard in light mode showing today's tasks, habits, gym level, monthly savings and year progress.",
      caption: "Dashboard: today's plan, habits, gym level and year progress.",
      width: 1280,
      height: 720,
    },
  },
  {
    number: "02",
    title: "Hunter gym log",
    body: "Log workouts, sets and personal records, earn XP, finish daily quests and climb from E to S rank. Gym screens switch to the blue Hunter System; the rest of Lifevels stays quiet.",
    image: {
      src: "/landing/gym-dark.png",
      alt: "Hunter System gym screen in dark mode with rank ladder, daily quests and workout log.",
      caption: "Hunter System: workouts, quests, sets and XP in the dark gym theme.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "03",
    title: "Money in ₹",
    body: "Accounts, transactions, budgets, savings goals and investments with Indian grouping (₹1,25,000). Import bank statement PDFs or CSVs and CAMS or KFintech CAS files after a preview; re-imports flag duplicates.",
    image: {
      src: "/landing/finance-light.png",
      alt: "Lifevels Finance screen with accounts, budgets, spending and savings in Indian rupees.",
      caption: "Finance: accounts, budgets, spending and savings in Indian rupees.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "04",
    title: "Integrations",
    body: "Sync Google Calendar events and Strava activities: runs, rides and walks become workouts with XP. Optional Gmail bank alerts arrive as transactions for you to confirm or reject.",
    image: {
      src: "/landing/integrations-light.png",
      alt: "Lifevels Integrations settings with Google Calendar, Gmail alerts and Strava connections.",
      caption: "Integrations: Calendar, Gmail alerts and Strava stay off until you connect them.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "05",
    title: "AI agent, on your terms",
    body: "Ask Lifevels to read your day, add tasks, log habits, append journal entries, record expenses or log workouts. Every change waits for Confirm, Edit or Reject, money actions always ask, and auto-apply is opt-in per simple non-money tool. Voice input transcribes on-device in English, Hindi and Hinglish.",
    image: {
      src: "/landing/agent-light.png",
      alt: "Lifevels agent settings showing the model setup and confirmation controls.",
      caption: "Ask Lifevels: every change waits for Confirm, Edit or Reject.",
      width: 1280,
      height: 800,
    },
  },
  {
    number: "06",
    title: "Installable PWA",
    body: "Add Lifevels to your laptop or phone home screen. An offline page covers dropped connections, and push reminders cover the morning quest, habits, the evening journal and an optional check-in.",
    image: {
      src: "/landing/mobile-light.png",
      alt: "Lifevels dashboard on a phone showing the bottom tab bar and compact daily view.",
      caption: "Installed on a phone: the same daily loop with bottom tabs.",
      width: 390,
      height: 844,
    },
  },
];

export function ModuleIndex() {
  const [active, setActive] = React.useState(0);
  const current = MODULES[active];

  return (
    <section id="features" aria-labelledby="features-title" className="border-t border-border bg-bg py-16 lg:py-24">
      <div className="mx-auto w-full max-w-[1280px] px-5 sm:px-8 lg:px-10">
        <h2
          id="features-title"
          className="min-w-0 max-w-[16ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
        >
          Six modules, one quiet place.
        </h2>
        <p className="mt-5 max-w-[50ch] text-pretty text-[16px] leading-relaxed text-text-muted">
          Most of Lifevels is a calm Notion-style planner. Inside the gym module it turns into a
          blue Hunter System.
        </p>
      </div>

      <div
        id="screenshots"
        className="mx-auto mt-10 w-full max-w-[1280px] scroll-mt-24 px-5 sm:px-8 lg:mt-14 lg:px-10"
      >
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-16">
          <ul aria-label="Lifevels modules" className="min-w-0">
            {MODULES.map((module, index) => {
              const selected = active === index;
              return (
                <li key={module.number} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    aria-pressed={selected}
                    onMouseEnter={() => setActive(index)}
                    onFocus={() => setActive(index)}
                    onClick={() => setActive(index)}
                    className="relative grid w-full grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 px-4 py-5 text-left transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent sm:gap-x-6 sm:py-6"
                  >
                    {selected ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-0.5 bg-accent"
                      />
                    ) : null}
                    <span
                      className={`text-[12px] tabular-nums leading-7 ${
                        selected ? "text-accent-text" : "text-text-muted"
                      }`}
                    >
                      {module.number}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block font-marketing text-[24px] font-semibold leading-snug tracking-[-0.02em] transition-colors duration-150 ease-out ${
                          selected ? "text-text" : "text-text-muted"
                        }`}
                      >
                        {module.title}
                      </span>
                      <span className="mt-2 block text-pretty text-[16px] leading-relaxed text-text-muted">
                        {module.body}
                      </span>
                    </span>
                  </button>
                  {selected ? (
                    <figure className="px-4 pb-6 lg:hidden">
                      <div className="overflow-hidden rounded-lg border border-border bg-bg-subtle">
                        <Image
                          src={module.image.src}
                          alt={module.image.alt}
                          width={module.image.width}
                          height={module.image.height}
                          unoptimized
                          sizes="(min-width: 1024px) 520px, 100vw"
                          className="h-auto w-full"
                        />
                      </div>
                      <figcaption className="mt-2 text-[12px] leading-relaxed text-text-muted">
                        {module.image.caption}
                      </figcaption>
                    </figure>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div
            data-testid="module-preview"
            className="hidden min-w-0 lg:sticky lg:top-24 lg:block"
          >
            <figure>
              <div className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-lg border border-border bg-bg-subtle">
                <Image
                  key={current.image.src}
                  src={current.image.src}
                  alt={current.image.alt}
                  width={current.image.width}
                  height={current.image.height}
                  unoptimized
                  sizes="(min-width: 1024px) 460px, 100vw"
                  className="h-full w-full object-contain"
                />
              </div>
              <figcaption className="mt-3 max-w-[52ch] text-[12px] leading-relaxed text-text-muted">
                {current.image.caption}
              </figcaption>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}
