import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { Download, HardDrive } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Button } from "@/components/ui/button";
import { getDb } from "@/server/db/context";
import { jobRuns } from "@/server/db/schema";
import { formatDate } from "@/lib/dates";
import { formatBytes } from "@/lib/format-bytes";
import { listBackups } from "@/server/jobs/backups";
import { getCurrentUser } from "@/server/system/current-user";
import { BackupNowButton } from "./backup-now-button";
import { SettingsFrame } from "../settings-frame";

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser().catch(() => null);
  return { title: user?.role === "owner" ? "Data & backups" : "Data" };
}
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

async function loadOwnerData() {
  const db = await getDb();
  const [backups, recentRuns] = await Promise.all([
    listBackups(10),
    db.select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(8),
  ]);
  return { backups, recentRuns };
}

export default async function DataSettingsPage() {
  const user = await getCurrentUser().catch(() => null);
  const isOwner = user?.role === "owner";
  const ownerData = isOwner ? await loadOwnerData() : null;

  return (
    <SettingsFrame
      active="data"
      title={isOwner ? "Data & backups" : "Data"}
      description={isOwner ? "Export, back up, and review jobs." : "Export your data."}
    >
      <Section title="Export" description="JSON snapshot or per-table CSV.">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/api/export/json" download>
              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Download JSON
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/api/export/csv" download>
              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Download CSV (zip)
            </a>
          </Button>
        </div>
        <p className="mt-3 max-w-[640px] text-[12px] leading-relaxed text-text-muted">
          {isOwner
            ? "Exports include every table in the database, except agent model settings and encrypted API keys. Full backups stay whole-database copies. Store exports somewhere private."
            : "Exports include every table in your database, except agent model settings and encrypted API keys. Store exports somewhere private."}
        </p>
      </Section>

      {ownerData ? (
        <>
          <Section
            id="backups"
            title="Database backups"
            description="Nightly at 02:30 IST. Keeps 30 dated folders."
            action={ownerData.backups.length > 0 ? <BackupNowButton /> : undefined}
          >
            {ownerData.backups.length === 0 ? (
              <EmptyState
                icon={HardDrive}
                title="No backups yet."
                action={<BackupNowButton />}
              />
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {ownerData.backups.map((backup) => (
                  <li
                    key={backup.folder}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[12px] text-text">{backup.folder}/</p>
                      <p className="text-[12px] tabular-nums text-text-muted">
                        {formatDate(backup.date)} · system {formatBytes(backup.systemSize)} ·{" "}
                        {backup.userCount} user db{backup.userCount === 1 ? "" : "s"}{" "}
                        {formatBytes(backup.usersSize)} · total {formatBytes(backup.totalSize)}
                      </p>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <a href={`/api/backups/${encodeURIComponent(backup.filename)}`} download>
                        <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        Download
                      </a>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 max-w-[640px] text-[12px] leading-relaxed text-text-muted">
              Showing the {ownerData.backups.length === 0 ? "latest" : `latest ${ownerData.backups.length}`} backup
              {ownerData.backups.length === 1 ? "" : "s"}. Each folder holds the system database and every
              user&apos;s database; you can download your own copy. Older copies are pruned
              automatically. For host-level cron and off-VM copies, see the README.
            </p>
          </Section>

          <Section title="Scheduled jobs" description="Recent scheduled runs.">
            {ownerData.recentRuns.length === 0 ? (
              <EmptyState
                title="No job runs yet."
                action={
                  <Button asChild variant="outline" size="sm">
                    <a href="#backups">Run a backup</a>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {ownerData.recentRuns.map((run) => (
                  <li key={run.id} className="py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="font-mono text-[12px] text-text">{run.jobName}</span>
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
        </>
      ) : null}
    </SettingsFrame>
  );
}
