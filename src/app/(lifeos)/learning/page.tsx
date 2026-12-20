import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { LearningFieldCreateForm } from "@/components/learning/LearningFieldCreateForm";
import { LearningNotesFeed } from "@/components/learning/LearningNotesFeed";
import { TYPE_LABELS, formatHours } from "@/components/learning/format";
import { areaColorVar } from "@/lib/area-colors";
import { todayISO } from "@/lib/dates";
import { resolveIcon } from "@/lib/icons";
import { getLearningOverview } from "@/server/services/learning";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Learning" };

export default async function LearningPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const overview = await getLearningOverview(today);
  const { fields, inProgress, todayNotes, recentNotes, weekMinutes, monthMinutes } = overview;

  return (
    <Page>
      <PageHeader
        icon={BookOpen}
        title="Learning"
        description="Courses, books, topics and projects across fields, with study hours and a running feed of what you learned."
      />

      <Section
        title="Fields"
        description={
          fields.length > 0
            ? `${formatHours(weekMinutes)} this week · ${formatHours(monthMinutes)} this month across ${fields.length} ${fields.length === 1 ? "field" : "fields"}.`
            : "Study time this week and this month, per field."
        }
      >
        {fields.length > 0 ? (
          <ul className="divide-y divide-border">
            {fields.map((field) => {
              const Icon = resolveIcon(field.icon);
              const color = areaColorVar(field.color);
              return (
                <li key={field.id}>
                  <Link
                    href={`/learning/${field.id}`}
                    className="-mx-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 rounded-md px-2 py-3.5 transition-colors duration-150 ease-out hover:bg-bg-subtle"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bg-muted"
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" strokeWidth={1.75} style={{ color }} />
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate text-[14px] font-medium text-text">
                          {field.name}
                        </span>
                        <p className="mt-0.5 truncate text-[12px] tabular-nums text-text-muted">
                          {formatHours(field.weekMinutes)} this week ·{" "}
                          {formatHours(field.monthMinutes)} this month
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {(() => {
                        const pct =
                          field.itemCount > 0
                            ? Math.round((field.completedCount / field.itemCount) * 100)
                            : 0;
                        const circumference = 2 * Math.PI * 14;
                        return (
                          <div
                            className="relative h-9 w-9 shrink-0"
                            role="img"
                            aria-label={
                              field.itemCount > 0
                                ? `${field.completedCount} of ${field.itemCount} items done`
                                : "No items yet"
                            }
                          >
                            <svg viewBox="0 0 36 36" className="h-9 w-9 -rotate-90" aria-hidden="true">
                              <circle
                                cx="18"
                                cy="18"
                                r="14"
                                fill="none"
                                stroke="var(--bg-muted)"
                                strokeWidth="3"
                              />
                              {field.itemCount > 0 ? (
                                <circle
                                  cx="18"
                                  cy="18"
                                  r="14"
                                  fill="none"
                                  stroke={color}
                                  strokeWidth="3"
                                  strokeLinecap="round"
                                  strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
                                />
                              ) : null}
                            </svg>
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-medium tabular-nums text-text">
                              {field.itemCount > 0 ? `${field.completedCount}/${field.itemCount}` : "—"}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={BookOpen}
            title="No learning fields yet."
            action={
              <Link
                href="#new-field"
                className="inline-flex h-11 items-center gap-2 rounded-md bg-accent px-3.5 text-[13px] font-medium text-white transition-colors duration-150 ease-out hover:bg-accent-hover md:h-9"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Add a field
              </Link>
            }
          />
        )}
      </Section>

      <Section
        title="New field"
        description="Group study by discipline — AI/ML, System Design, a language you're learning."
      >
        <details id="new-field" className="group" open={fields.length === 0}>
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
            <Plus
              className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-45"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Add a field
          </summary>
          <div className="mt-4">
            <LearningFieldCreateForm />
          </div>
        </details>
      </Section>

      <Section
        title="In progress"
        description="Items you're actively studying, across all fields."
      >
        {inProgress.length > 0 ? (
          <ul className="divide-y divide-border">
            {inProgress.map((item) => {
              const color = areaColorVar(item.fieldColor);
              return (
                <li key={item.id} className="py-3.5 first:pt-1">
                  <Link
                    href={`/learning/${item.fieldId}`}
                    className="group block rounded-md transition-colors duration-150 ease-out"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="min-w-0 text-[14px] font-medium text-text underline-offset-4 group-hover:underline">
                        {item.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-x-2.5 text-[12px] text-text-muted">
                        <span>{TYPE_LABELS[item.type] ?? item.type}</span>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: color }}
                            aria-hidden="true"
                          />
                          {item.fieldName}
                        </span>
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="min-w-0 flex-1">
                        <ProgressBar
                          value={item.progressPct}
                          max={100}
                          hideLabel
                          label={`${item.title} progress`}
                          color={color}
                        />
                      </div>
                      <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                        {item.progressPct}%
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={BookOpen}
            title="Nothing in progress right now."
            action={
              <Link
                href={fields.length > 0 ? `/learning/${fields[0].id}` : "#new-field"}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline"
              >
                {fields.length > 0 ? `Open ${fields[0].name}` : "Add a field"}
              </Link>
            }
          />
        )}
      </Section>

      <Section
        title="Today I learned"
        description="A quick line whenever something clicks. Notes stay here as a feed."
      >
        <LearningNotesFeed
          fields={fields.map((field) => ({ id: field.id, name: field.name }))}
          today={today}
          todayNotes={todayNotes}
          recentNotes={recentNotes}
        />
      </Section>
    </Page>
  );
}
