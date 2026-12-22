import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArchiveRestore, ArrowRight } from "lucide-react";
import { asc } from "drizzle-orm";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { EmptyState } from "@/components/lifeos/empty-state";
import { TrackerCard } from "@/components/trackers/TrackerCard";
import { TrackerCreateButton } from "@/components/trackers/TrackerCreateButton";
import { ScreenTimeLogSheet } from "@/components/trackers/ScreenTimeLogSheet";
import {
  createScreenTimeTemplateAction,
  toggleTrackerActiveAction,
} from "@/components/trackers/actions";
import { Button } from "@/components/ui/button";
import { todayISO } from "@/lib/dates";
import { resolveIcon } from "@/lib/icons";
import { getDb } from "@/server/db/context";
import { areas } from "@/server/db/schema";
import {
  getTrackersOverview,
  isScreenTimeTracker,
  SCREEN_TIME_TEMPLATE,
} from "@/server/services/trackers";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Hobbies" };

export default async function HobbiesPage({
  searchParams,
}: {
  searchParams: Promise<{ screenTime?: string }>;
}) {
  const db = await getDb();
  const params = await searchParams;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const [overview, areaRows] = await Promise.all([
    getTrackersOverview(today),
    db
      .select({ id: areas.id, name: areas.name, color: areas.color })
      .from(areas)
      .orderBy(asc(areas.sortOrder), asc(areas.name)),
  ]);

  const active = overview.filter((tracker) => tracker.active);
  const archived = overview.filter((tracker) => !tracker.active);
  const hasBadminton = overview.some((tracker) => /badminton/i.test(tracker.name));
  const screenTimeTrackers = active.filter((tracker) => isScreenTimeTracker(tracker));
  const templateNames = new Set(overview.map((tracker) => tracker.name));
  const needsScreenTimeTemplate = SCREEN_TIME_TEMPLATE.some(
    (preset) => !templateNames.has(preset.name),
  );

  return (
    <Page>
      <PageHeader icon={Activity} title="Hobbies" description="Things you do for joy." />

      <Section
        title="Trackers"
        description="One-tap log for today."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {active.length > 0 ? (
              <TrackerCreateButton areas={areaRows} hasBadminton={hasBadminton} primary />
            ) : null}
            {needsScreenTimeTemplate ? (
              <form action={createScreenTimeTemplateAction}>
                <Button type="submit" variant="ghost" size="sm" className="h-11 lg:h-8">
                  Add screen-time trackers
                </Button>
              </form>
            ) : null}
            <ScreenTimeLogSheet
              trackers={screenTimeTrackers.map((tracker) => ({
                id: tracker.id,
                name: tracker.name,
                unit: tracker.unit,
                kind: tracker.kind,
                targetValue: tracker.targetValue,
              }))}
              today={today}
              initialOpen={params.screenTime === "1"}
              showTrigger={screenTimeTrackers.length > 0}
            />
          </div>
        }
      >
        {active.length > 0 ? (
          <ul className="divide-y divide-border">
            {active.map((tracker) => (
              <TrackerCard key={tracker.id} tracker={tracker} today={today} />
            ))}
          </ul>
        ) : (
          <div className="space-y-3">
            <EmptyState
              icon={Activity}
              title="No active trackers yet. Log anything you do for joy — reading, badminton, guitar."
              action={
                <TrackerCreateButton
                  areas={areaRows}
                  hasBadminton={hasBadminton}
                  label="Add a tracker"
                  primary
                />
              }
            />
            <p className="text-[12px] text-text-muted">
              Looking for workouts?{" "}
              <Link
                href="/gym"
                className="inline-flex items-center gap-1 font-medium text-accent-text underline-offset-4 hover:underline"
              >
                Gym lives in Hunter mode
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </p>
          </div>
        )}
      </Section>

      {archived.length > 0 ? (
        <Section title="Archived" description="Kept for history.">
          <ul className="divide-y divide-border">
            {archived.map((tracker) => {
              const Icon = resolveIcon(tracker.icon);
              return (
                <li
                  key={tracker.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                >
                  <Link
                    href={`/hobbies/${tracker.id}`}
                    className="flex min-w-0 items-center gap-2.5 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:text-text"
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate font-medium">{tracker.name}</span>
                  </Link>
                  <form action={toggleTrackerActiveAction}>
                    <input type="hidden" name="id" value={tracker.id} />
                    <Button type="submit" variant="outline" size="sm" className="h-11 lg:h-8">
                      <ArchiveRestore className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      Restore
                    </Button>
                  </form>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}
    </Page>
  );
}
