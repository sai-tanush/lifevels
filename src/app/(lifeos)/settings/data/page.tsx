import type { Metadata } from "next";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { ArrowLeft, Download, HardDrive } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Button } from "@/components/ui/button";
import { db } from "@/server/db/client";
import { jobRuns } from "@/server/db/schema";
import { formatBytes, listBackups } from "@/server/jobs/backups";
import { BackupNowButton } from "./backup-now-button";

export const metadata: Metadata = { title: "Data & backups" };
export const dynamic = "force-dynamic";

function formatRunTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

const STATUS_TONE: Record<string, string> = {
  success: "text-success",
  error: "text-danger",
  running: "text-text-muted",
  skipped: "text-text-muted",
};

export default async function DataSettingsPage() {
  const [backups, recentRuns] = await Promise.all([
    listBackups(10),
    db.select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(8),
  ]);

  return (
    <Page>
      <PageHeader
        icon={HardDrive}
        title="Data & backups"
        description="Export everything, run an on-demand SQLite backup, and see recent scheduled jobs."
        actions={
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Settings
          </Link>
        }
      />

      <Section
        title="Export"
        description="Download all tables. JSON is a single full snapshot; CSV is one file per table inside a zip."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/api/export/json" download>
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Download JSON
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/api/export/csv" download>
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Download CSV (zip)
            </a>
          </Button>
        </div>
        <p className="mt-3 max-w-[640px] text-[12px] leading-relaxed text-text-muted">
          Exports include every table in the database, including settings and integration state.
          Store them somewhere private.
        </p>
      </Section>

      <Section
        title="Database backups"
        description="Nightly at 02:30 IST into data/backups, keeping the last 30 copies."
        action={<BackupNowButton />}
      >
        {backups.length === 0 ? (
          <EmptyState
            icon={HardDrive}
            title="No backups yet. Use “Download DB backup now” to create the first one."
          />
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {backups.map((backup) => (
              <li
                key={backup.filename}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-[12.5px] text-text">{backup.filename}</p>
                  <p className="text-[12px] tabular-nums text-text-muted">
                    {backup.date} · {formatBytes(backup.size)}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/backups/${encodeURIComponent(backup.filename)}`} download>
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Download
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 max-w-[640px] text-[12px] leading-relaxed text-text-muted">
          Showing the {backups.length === 0 ? "latest" : `latest ${backups.length}`} backup
          {backups.length === 1 ? "" : "s"}. Older copies are pruned automatically. For host-level
          cron and off-VM copies, see the README.
        </p>
      </Section>

      <Section
        title="Scheduled jobs"
        description="Runs every job in Asia/Kolkata: nightly backup, daily rollover, quest resolve, calendar sync and reminders."
      >
        {recentRuns.length === 0 ? (
          <EmptyState
            title="No job runs recorded yet. Jobs log here as their schedules fire."
          />
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {recentRuns.map((run) => (
              <li key={run.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="font-mono text-[12.5px] text-text">{run.jobName}</span>
                    <span
                      className={`text-[11px] font-medium ${
                        STATUS_TONE[run.status] ?? "text-text-muted"
                      }`}
                    >
                      {run.status}
                    </span>
                  </div>
                  <span className="text-[12px] tabular-nums text-text-muted">
                    {formatRunTime(run.startedAt)}
                    {run.durationMs != null ? ` · ${run.durationMs} ms` : ""}
                  </span>
                </div>
                {run.message ? (
                  <p className="mt-0.5 break-words text-[12px] text-text-muted">{run.message}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Page>
  );
}
