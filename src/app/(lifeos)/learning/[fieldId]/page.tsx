import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight, Settings2 } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { YearHeatmap } from "@/components/charts/YearHeatmap";
import { LearningBoard } from "@/components/learning/LearningBoard";
import { LearningFieldSettings } from "@/components/learning/LearningFieldSettings";
import { LearningHoursChart } from "@/components/learning/LearningHoursChart";
import { LearningSessionLogger } from "@/components/learning/LearningSessionLogger";
import { LearningSessionSheetButton } from "@/components/learning/LearningSessionSheetButton";
import { StartSessionButton } from "@/components/learning/StartSessionButton";
import { formatHours, formatMinutesHours } from "@/components/learning/format";
import { areaColorVar } from "@/lib/area-colors";
import { formatDate, todayISO } from "@/lib/dates";
import { resolveIcon } from "@/lib/icons";
import { getFieldDetail } from "@/server/services/learning";
import { getAppSettings } from "@/server/settings";

type Params = Promise<{ fieldId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { fieldId } = await params;
  const { timezone } = await getAppSettings();
  const detail = await getFieldDetail(fieldId, todayISO(timezone));
  return { title: detail ? detail.field.name : "Learning field" };
}

export default async function LearningFieldPage({ params }: { params: Params }) {
  const { fieldId } = await params;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const detail = await getFieldDetail(fieldId, today);
  if (!detail) notFound();

  const { field, items, weekly, counts, heatmap, monthly, recentSessions, year } = detail;
  const Icon = resolveIcon(field.icon);
  const color = areaColorVar(field.color);
  const weekEmpty = weekly.weekMinutes === 0;
  const monthEmpty = weekly.monthMinutes === 0;
  const description =
    counts.total === 0
      ? "No items yet."
      : `${counts.completed} of ${counts.total} ${counts.total === 1 ? "item" : "items"} done.`;

  return (
    <Page className="@container">
      <div className="mb-4 flex items-center gap-1.5 text-[12px] text-text-muted">
        <Link
          href="/learning"
          className="inline-flex h-11 items-center gap-1.5 transition-colors duration-150 ease-out hover:text-text md:h-8"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Learning
        </Link>
        <ChevronRight
          className="h-3.5 w-3.5 text-text-muted/70"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="truncate text-text">{field.name}</span>
      </div>

      <PageHeader icon={Icon} title={field.name} description={description} />

      <Section
        title="Study at a glance"
        action={
          <div className="md:hidden">
            <LearningSessionSheetButton
              fieldId={field.id}
              items={items.map((item) => ({ id: item.id, title: item.title }))}
              today={today}
            />
          </div>
        }
      >
        <div className="flex flex-wrap items-start gap-x-10 gap-y-6">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <StatTile
              className="min-w-[112px]"
              label="This week"
              value={
                weekEmpty ? (
                  <span className="text-text-muted">—</span>
                ) : (
                  formatHours(weekly.weekMinutes)
                )
              }
              hint={weekEmpty ? "No study this week yet." : "Monday to Sunday."}
            />
            {weekEmpty ? <StartSessionButton /> : null}
          </div>
          <StatTile
            className="min-w-[112px]"
            label="This month"
            value={
              monthEmpty ? (
                <span className="text-text-muted">—</span>
              ) : (
                formatHours(weekly.monthMinutes)
              )
            }
            hint={monthEmpty ? "No study this month yet." : "Sessions logged this month."}
          />
          <StatTile
            className="min-w-[112px]"
            label={`Total in ${year}`}
            value={formatHours(weekly.yearMinutes)}
            hint={`${weekly.activeDays} active ${weekly.activeDays === 1 ? "day" : "days"}`}
          />
          <StatTile
            className="min-w-[112px]"
            label="Items done"
            value={`${counts.completed} / ${counts.total}`}
            hint={
              counts.total === 0
                ? "Add an item below."
                : `${counts.inProgress} in progress · ${counts.planned} planned`
            }
          />
        </div>
      </Section>

      <Section
        id="study-session"
        title="Study session"
        description="Start the timer or log minutes."
        className="hidden md:block"
      >
        <LearningSessionLogger
          fieldId={field.id}
          items={items.map((item) => ({ id: item.id, title: item.title }))}
          today={today}
        />
      </Section>

      <Section title="Items" description="Planned, in progress and done.">
        <LearningBoard
          fieldId={field.id}
          fieldColor={color}
          items={items.map((item) => ({
            id: item.id,
            title: item.title,
            type: item.type,
            status: item.status,
            progressPct: item.progressPct,
            url: item.url,
            notes: item.notes,
            startedAt: item.startedAt,
            finishedAt: item.finishedAt,
          }))}
        />
      </Section>

      <section className="border-t border-border py-8 md:py-12">
        <LearningHoursChart data={monthly} color={color} year={year} />
      </section>

      <section className="border-t border-border py-8 md:py-12">
        <div className="mb-3">
          <h3 className="text-[14px] font-semibold leading-snug text-text">Year heatmap</h3>
          <p className="text-[12px] text-text-muted">
            {formatMinutesHours(weekly.yearMinutes)} of study across {weekly.activeDays}{" "}
            {weekly.activeDays === 1 ? "day" : "days"} in {year}.
          </p>
        </div>
        <YearHeatmap data={heatmap} year={year} color={color} unit="min" />
      </section>

      <Section
        title="Recent sessions"
        description={recentSessions.length === 0 ? "Nothing logged yet." : "Latest sessions."}
      >
        {recentSessions.length > 0 ? (
          <ul className="divide-y divide-border">
            {recentSessions.map((session) => (
              <li key={session.id} className="py-3 first:pt-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="text-[13px] font-medium tabular-nums text-text">
                      {formatDate(session.date)}
                    </span>
                    <span className="text-[13px] tabular-nums text-text">
                      {formatMinutesHours(session.minutes)}
                    </span>
                    <span className="text-[12px] text-text-muted">
                      {session.itemTitle ?? "General study"}
                    </span>
                  </div>
                </div>
                {session.notes ? (
                  <p className="mt-1 max-w-[600px] whitespace-pre-wrap text-[13px] leading-relaxed text-text-muted">
                    {session.notes}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-text-muted">
            Nothing yet. Start the timer above or log a session manually.
          </p>
        )}
      </Section>

      <Section title="Field settings" description="Rename, recolor or remove.">
        <details className="group">
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
            <Settings2
              className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-45"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Edit field
          </summary>
          <div className="mt-4">
            <LearningFieldSettings
              field={{ id: field.id, name: field.name, icon: field.icon, color: field.color }}
            />
          </div>
        </details>
      </Section>
    </Page>
  );
}
