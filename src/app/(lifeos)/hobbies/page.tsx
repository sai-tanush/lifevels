import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArchiveRestore, Plus } from "lucide-react";
import { asc } from "drizzle-orm";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { EmptyState } from "@/components/lifeos/empty-state";
import { TrackerCard } from "@/components/trackers/TrackerCard";
import { TrackerCreateForm } from "@/components/trackers/TrackerCreateForm";
import { toggleTrackerActiveAction } from "@/components/trackers/actions";
import { Button } from "@/components/ui/button";
import { todayISO } from "@/lib/dates";
import { resolveIcon } from "@/lib/icons";
import { db } from "@/server/db/client";
import { areas } from "@/server/db/schema";
import { getTrackersOverview } from "@/server/services/trackers";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Hobbies" };

export default async function HobbiesPage() {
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

  return (
    <Page>
      <PageHeader
        icon={Activity}
        title="Hobbies"
        description="Badminton, reading, meditation and anything else worth tracking. Log today, see this week against target and watch the streaks build."
      />

      <Section
        title="Trackers"
        description="One-tap log for today. Weeks run Monday to Sunday."
      >
        {active.length > 0 ? (
          <ul className="divide-y divide-border">
            {active.map((tracker) => (
              <TrackerCard key={tracker.id} tracker={tracker} today={today} />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Activity}
            title="No active trackers yet."
            action={
              <Link
                href="#new-tracker"
                className="inline-flex h-11 items-center gap-2 rounded-md bg-accent px-3.5 text-[13px] font-medium text-white transition-colors duration-150 ease-out hover:bg-accent-hover md:h-9"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Add a tracker
              </Link>
            }
          />
        )}
      </Section>

      <Section title="New tracker" description="Bool, count, duration or plain numbers.">
        <details id="new-tracker" className="group" open={active.length === 0}>
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
            <Plus
              className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-45"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Add a tracker
          </summary>
          <div className="mt-4">
            <TrackerCreateForm areas={areaRows} hasBadminton={hasBadminton} />
          </div>
        </details>
      </Section>

      {archived.length > 0 ? (
        <Section
          title="Archived"
          description="Kept for history. Restore a tracker to log it from the list again."
        >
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
                    <Button type="submit" variant="outline" size="sm" className="h-11 md:h-8">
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
