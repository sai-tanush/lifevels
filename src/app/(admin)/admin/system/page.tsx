import type { Metadata } from "next";
import Link from "next/link";
import { Server, TriangleAlert } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { EmptyState } from "@/components/lifeos/empty-state";
import { DataTable } from "@/components/lifeos/data-table";
import { Badge } from "@/components/ui/badge";
import { BannerForm } from "@/components/admin/system/banner-form";
import { RateLimitForm } from "@/components/admin/system/rate-limit-form";
import { RunJobButton } from "@/components/admin/system/run-job-button";
import { RetryEmailButton } from "@/components/admin/system/retry-email-button";
import { SignupPolicyPanel } from "@/components/admin/system/signup-policy-panel";
import { WaitlistPanel } from "@/components/admin/system/waitlist-panel";
import { DemoDataPanel } from "@/components/admin/system/demo-data-panel";
import { requireSuperAdmin } from "@/server/admin/guard";
import { getAdminDemoStatus } from "@/server/admin/demo";
import { getBackupOverview } from "@/server/admin/system/backups";
import { getEmailOutboxOverview } from "@/server/admin/system/email";
import { getJobsOverview } from "@/server/admin/system/jobs";
import { getMaintenanceBanner } from "@/server/admin/system/maintenance";
import { getRuntimeOverview } from "@/server/admin/system/runtime";
import { getSecurityOverview } from "@/server/admin/system/security";
import { getSignupPolicyView } from "@/server/admin/system/signup-policy";
import { listWaitlistEntries } from "@/server/system/waitlist";
import { getStorageOverview } from "@/server/admin/system/storage";
import { getAdminReauthFlags } from "@/server/admin/reauth-flags";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/format-bytes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "System" };

const WHEN_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const DAY_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

const REASON_LABELS: Record<string, string> = {
  ok: "OK",
  wrong_password: "Wrong password",
  unverified: "Email unverified",
  disabled: "Account disabled",
  deletion_due: "Deletion due",
  rate_limited: "Rate limited",
  not_allowed: "Not allowed",
  failed: "Failed",
};

function formatWhen(date: Date | null): string {
  return date ? WHEN_FORMAT.format(date) : "—";
}

function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return DAY_FORMAT.format(new Date(Date.UTC(year, month - 1, day)));
}

function formatUptime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${seconds}s`;
}

function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "success" || status === "sent" || status === "active"
      ? "border-success/30 bg-success/10 text-success"
      : status === "error" || status === "dead" || status === "failed"
        ? "border-danger/30 bg-danger/10 text-danger"
        : status === "skipped" || status === "pending" || status === "expired"
          ? "border-warning/30 bg-warning/10 text-warning"
          : status === "running" || status === "sending"
            ? "border-accent/30 bg-accent/10 text-accent-text"
            : "";
  return (
    <Badge className={cn("border", tone)} data-testid={`system-status-${status}`}>
      {statusLabel(status)}
    </Badge>
  );
}

export default async function AdminSystemPage() {
  const admin = await requireSuperAdmin();
  const now = new Date();
  const jobs = getJobsOverview(now);
  const backups = await getBackupOverview();
  const storage = getStorageOverview();
  const outbox = getEmailOutboxOverview();
  const security = getSecurityOverview(now);
  const runtime = getRuntimeOverview();
  const banner = getMaintenanceBanner() ?? "";
  const signup = getSignupPolicyView();
  const waitlistEntries = listWaitlistEntries().map((entry) => ({
    id: entry.id,
    email: entry.email,
    source: entry.source,
    createdAt: entry.createdAt.toISOString(),
  }));
  const demo = getAdminDemoStatus();
  const reauth = getAdminReauthFlags(admin.id);

  return (
    <Page width="dashboard">
      <PageHeader
        icon={Server}
        title="System"
        description="Jobs, backups, storage, email, security and system controls. Metadata only — never user content."
        actions={
          <Link
            href="/admin/audit"
            className="text-[12px] text-text-muted underline-offset-2 hover:text-text hover:underline"
          >
            Audit log
          </Link>
        }
      />

      <Section
        id="demo-data"
        title="Demo data"
        description="Load or remove the marked sample set for testing the admin with believable data."
      >
        <DemoDataPanel status={demo} reauth={reauth} />
      </Section>

      <Section
        title="Jobs"
        description="Every registered job with its schedule, last run, status and failures in the last 7 days."
      >
        <DataTable
          ariaLabel="Registered jobs"
          getRowKey={(row) => row.name}
          emptyLabel="No jobs are registered."
          rows={jobs}
          columns={[
            {
              key: "name",
              header: "Job",
              render: (row) => (
                <div className="min-w-0">
                  <span className="font-medium text-text">{row.name}</span>
                  {row.lastRun?.message ? (
                    <p
                      className="mt-0.5 max-w-[360px] truncate text-[11px] text-text-muted"
                      title={row.lastRun.message}
                    >
                      {row.lastRun.message}
                    </p>
                  ) : null}
                </div>
              ),
            },
            {
              key: "schedule",
              header: "Schedule",
              render: (row) => (
                <div className="min-w-0">
                  <span className="font-mono text-[11px] text-text">{row.cron}</span>
                  <p className="mt-0.5 text-[11px] text-text-muted">
                    {row.timezone}
                    {row.localTime ? ` · ${row.localTime}` : ""}
                  </p>
                </div>
              ),
            },
            {
              key: "scope",
              header: "Scope",
              secondary: true,
              render: (row) => (
                <span className="text-[12px] text-text-muted">
                  {row.perUser ? "Per user" : "Global"}
                </span>
              ),
            },
            {
              key: "lastRun",
              header: "Last run",
              render: (row) =>
                row.lastRun ? (
                  <div className="min-w-0">
                    <span className="whitespace-nowrap text-[12px] text-text">
                      {formatWhen(row.lastRun.startedAt)}
                    </span>
                    <div className="mt-0.5">
                      <StatusBadge status={row.lastRun.status} />
                    </div>
                  </div>
                ) : (
                  <span className="text-[12px] text-text-muted">Never</span>
                ),
            },
            {
              key: "failures",
              header: "Failures · 7 d",
              align: "right",
              render: (row) => (
                <span className={row.failures7d > 0 ? "text-danger" : "text-text-muted"}>
                  {row.failures7d}
                </span>
              ),
            },
            {
              key: "action",
              header: "Action",
              align: "right",
              render: (row) =>
                row.perUser ? (
                  <span className="text-[12px] text-text-muted">Per-user</span>
                ) : (
                  <RunJobButton name={row.name} reauth={reauth} />
                ),
            },
          ]}
        />
      </Section>

      <Section
        title="Backups"
        description="Latest nightly backup job, newest backup folder and free space on the backup volume."
      >
        <div
          className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-2 @min-[980px]:grid-cols-4"
          data-testid="system-backups"
        >
          <div className="bg-bg p-4">
            <StatTile
              label="Last backup"
              value={backups.lastBackup ? backups.lastBackup.date : "None yet"}
              hint={
                backups.lastBackup
                  ? `${backups.lastBackup.userCount} user DB(s) · ${formatWhen(
                      new Date(backups.lastBackup.modifiedAt),
                    )}`
                  : "No backup folder found"
              }
            />
          </div>
          <div className="bg-bg p-4" data-testid="system-backup-size">
            <StatTile
              label="Backup size"
              value={backups.lastBackup ? formatBytes(backups.lastBackup.totalSize) : "—"}
              hint={
                backups.lastBackup
                  ? `System ${formatBytes(backups.lastBackup.systemSize)} · users ${formatBytes(
                      backups.lastBackup.usersSize,
                    )}`
                  : "Runs with the nightly-backup job"
              }
            />
          </div>
          <div className="bg-bg p-4">
            <StatTile
              label="Job status"
              value={backups.lastRun ? <StatusBadge status={backups.lastRun.status} /> : "Never"}
              hint={
                backups.lastRun
                  ? `Started ${formatWhen(backups.lastRun.startedAt)}`
                  : "No nightly-backup run recorded yet"
              }
            />
          </div>
          <div className="bg-bg p-4" data-testid="system-disk-free">
            <StatTile
              label="Disk free"
              value={backups.disk ? formatBytes(backups.disk.freeBytes) : "Unknown"}
              hint={
                backups.disk
                  ? `${Math.round(
                      (backups.disk.freeBytes / Math.max(1, backups.disk.totalBytes)) * 100,
                    )}% of ${formatBytes(backups.disk.totalBytes)}`
                  : "Disk usage unavailable"
              }
            />
          </div>
        </div>
        {backups.lastRun?.message ? (
          <p className="mt-3 text-[12px] leading-snug text-text-muted">
            Last job message:{" "}
            <span className="break-words text-text">{backups.lastRun.message}</span>
          </p>
        ) : null}
        {backups.recentBackups.length > 0 ? (
          <div className="mt-3">
            <p className="mb-1.5 text-[12px] font-medium text-text-muted">Recent backups</p>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {backups.recentBackups.map((backup) => (
                <li
                  key={backup.folder}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]"
                >
                  <span className="font-mono text-text">{backup.date}</span>
                  <span className="text-text-muted">
                    {formatBytes(backup.totalSize)} · {backup.userCount} user DB(s)
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section
        title="Storage"
        description="Database file sizes from file stat: system database plus per-user databases, largest first."
      >
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-3">
          <div className="bg-bg p-4" data-testid="system-storage-system">
            <StatTile
              label="System database"
              value={formatBytes(storage.system.size)}
              hint={storage.system.exists ? "System DB file" : "System DB file not found"}
            />
          </div>
          <div className="bg-bg p-4" data-testid="system-storage-users">
            <StatTile
              label="User databases"
              value={formatBytes(storage.usersTotal)}
              hint={`${storage.userCount} user DB file(s)`}
            />
          </div>
          <div className="bg-bg p-4" data-testid="system-storage-total">
            <StatTile
              label="Total storage"
              value={formatBytes(storage.totalBytes)}
              hint="System + user databases"
            />
          </div>
        </div>
        <div className="mt-4">
          <p className="mb-1.5 text-[12px] font-medium text-text-muted">Top 10 user databases</p>
          <DataTable
            ariaLabel="Largest user databases"
            getRowKey={(row) => row.id}
            emptyLabel="No user databases yet."
            rows={storage.topUsers}
            columns={[
              {
                key: "user",
                header: "User",
                render: (row) => <span className="text-text">{row.maskedEmail}</span>,
              },
              {
                key: "role",
                header: "Role",
                secondary: true,
                render: (row) => <span className="text-text-muted">{row.role}</span>,
              },
              {
                key: "size",
                header: "Size",
                align: "right",
                render: (row) => (
                  <span className={row.exists ? "text-text" : "text-text-muted"}>
                    {formatBytes(row.size)}
                  </span>
                ),
              },
              {
                key: "share",
                header: "Share",
                align: "right",
                secondary: true,
                render: (row) => (
                  <span className="text-text-muted">
                    {storage.totalBytes > 0
                      ? `${((row.size / storage.totalBytes) * 100).toFixed(1)}%`
                      : "0.0%"}
                  </span>
                ),
              },
            ]}
          />
        </div>
      </Section>

      <Section
        title="Email outbox"
        description="System-wide transactional email counts by status and recent failed or dead rows. Variables are never shown."
      >
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[520px]:grid-cols-5">
          {(["pending", "sending", "sent", "failed", "dead"] as const).map((status) => (
            <div key={status} className="bg-bg p-3" data-testid={`system-email-count-${status}`}>
              <StatTile compact label={statusLabel(status)} value={outbox.counts[status]} />
            </div>
          ))}
        </div>
        <div className="mt-4">
          <p className="mb-1.5 text-[12px] font-medium text-text-muted">
            Recent failures · {outbox.failures.length} shown
          </p>
          {outbox.failures.length === 0 ? (
            <EmptyState title="No failed or dead emails." />
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {outbox.failures.map((row) => (
                <li
                  key={row.id}
                  data-testid="system-email-failure"
                  className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-text">{row.maskedEmail}</span>
                      <span className="font-mono text-[11px] text-text-muted">{row.template}</span>
                      <StatusBadge status={row.status} />
                      <span className="text-[11px] text-text-muted">{row.attempts} attempt(s)</span>
                    </div>
                    <p
                      className="break-words text-[12px] leading-snug text-text-muted"
                      title={row.error || undefined}
                    >
                      {row.error || "No error message recorded."}
                    </p>
                    <p className="text-[11px] tabular-nums text-text-muted">
                      {formatWhen(row.createdAt)}
                    </p>
                  </div>
                  <RetryEmailButton
                    id={row.id}
                    maskedEmail={row.maskedEmail}
                    reauth={reauth}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section
        title="Security"
        description="Failed sign-ins, rate-limit hits, API token creations and new accounts over 24 hours and 7 days."
      >
        <div data-testid="system-security-spikes" className="mb-4">
          {security.spikes.length === 0 ? (
            <p className="text-[12px] leading-snug text-text-muted">
              No spikes flagged. Flags trigger for failed sign-ins (25/h or 5+ and 3× the 7-day
              hourly average), 5+ keys at their limit in an hour or 25+ in a day, 10+ API tokens in
              a day, or 10+ signups in a day at 3× the prior average.
            </p>
          ) : (
            <ul className="space-y-2">
              {security.spikes.map((spike) => (
                <li
                  key={spike.kind}
                  className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px] text-text"
                >
                  <TriangleAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-text">{spike.label}</p>
                    <p className="mt-0.5 break-words text-[12px] leading-snug text-text-muted">
                      {spike.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-2 @min-[980px]:grid-cols-4">
          <div className="bg-bg p-4">
            <StatTile
              label="Failed sign-ins · 24 h"
              value={security.failed.last24h}
              hint={`${security.failed.last7d} in the last 7 days`}
            />
          </div>
          <div className="bg-bg p-4">
            <StatTile
              label="Rate-limit keys · 24 h"
              value={security.rateLimits.last24h}
              hint={`${security.rateLimits.last7d} at limit in 7 days`}
            />
          </div>
          <div className="bg-bg p-4">
            <StatTile
              label="API tokens · 24 h"
              value={security.apiTokens.last24h}
              hint={`${security.apiTokens.last7d} created in 7 days`}
            />
          </div>
          <div className="bg-bg p-4">
            <StatTile
              label="New accounts today"
              value={security.newUsers.today}
              hint={`${security.newUsers.total7d} in the last 7 days`}
            />
          </div>
        </div>

        <div className="mt-5 grid gap-6 @min-[980px]:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-text-muted">
              Failed sign-ins by reason
            </p>
            <DataTable
              ariaLabel="Failed sign-ins by reason"
              getRowKey={(row) => row.reason}
              emptyLabel="No failed sign-ins in the last 7 days."
              rows={security.failed.byReason}
              columns={[
                {
                  key: "reason",
                  header: "Reason",
                  render: (row) => (
                    <span className="text-text">{REASON_LABELS[row.reason] ?? row.reason}</span>
                  ),
                },
                { key: "day", header: "24 h", align: "right", render: (row) => row.last24h },
                { key: "week", header: "7 d", align: "right", render: (row) => row.last7d },
              ]}
            />
          </div>
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-text-muted">
              Failed sign-in IP prefixes · masked to /24 or /48
            </p>
            <DataTable
              ariaLabel="Failed sign-ins by masked IP prefix"
              getRowKey={(row) => row.prefix}
              emptyLabel="No failed sign-in IP prefixes recorded."
              rows={security.failed.ipPrefixes}
              columns={[
                {
                  key: "prefix",
                  header: "Prefix",
                  render: (row) => (
                    <span className="font-mono text-[11px] text-text">{row.prefix}</span>
                  ),
                },
                { key: "day", header: "24 h", align: "right", render: (row) => row.last24h },
                { key: "week", header: "7 d", align: "right", render: (row) => row.last7d },
              ]}
            />
          </div>
        </div>

        <div className="mt-5">
          <p className="mb-1.5 text-[12px] font-medium text-text-muted">
            Rate-limit hits · keys at their window limit in auth_attempts
          </p>
          <DataTable
            ariaLabel="Rate-limit hits"
            getRowKey={(row) => `${row.category}:${row.subject}:${row.windowStart.getTime()}`}
            emptyLabel="No auth_attempts keys reached their rate limit."
            rows={security.rateLimits.top}
            columns={[
              {
                key: "category",
                header: "Category",
                render: (row) => <span className="text-text">{row.label}</span>,
              },
              {
                key: "subject",
                header: "Subject (masked)",
                render: (row) => (
                  <span className="font-mono text-[11px] text-text-muted">{row.subject}</span>
                ),
              },
              {
                key: "count",
                header: "Count",
                align: "right",
                render: (row) => row.count,
              },
              {
                key: "limit",
                header: "Limit",
                align: "right",
                secondary: true,
                render: (row) => row.limit ?? "—",
              },
              {
                key: "window",
                header: "Window started",
                secondary: true,
                render: (row) => (
                  <span className="whitespace-nowrap text-[12px] text-text-muted">
                    {formatWhen(row.windowStart)}
                  </span>
                ),
              },
            ]}
          />
        </div>

        <div className="mt-5 grid gap-6 @min-[980px]:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-text-muted">
              API token creations · recent 5
            </p>
            <DataTable
              ariaLabel="Recent API token creations"
              getRowKey={(row) => row.id}
              emptyLabel="No API tokens created in the last 7 days."
              rows={security.apiTokens.recent}
              columns={[
                {
                  key: "user",
                  header: "User",
                  render: (row) => <span className="text-text">{row.maskedEmail}</span>,
                },
                {
                  key: "prefix",
                  header: "Prefix",
                  render: (row) => (
                    <span className="font-mono text-[11px] text-text-muted">{row.prefix}</span>
                  ),
                },
                {
                  key: "created",
                  header: "Created",
                  secondary: true,
                  render: (row) => (
                    <span className="whitespace-nowrap text-[12px] text-text-muted">
                      {formatWhen(row.createdAt)}
                    </span>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  render: (row) => <StatusBadge status={row.status} />,
                },
              ]}
            />
          </div>
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-text-muted">
              New accounts per day · last 7 days (IST)
            </p>
            <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[520px]:grid-cols-7">
              {security.newUsers.days.map((day) => (
                <div key={day.date} className="bg-bg p-2.5" data-testid="system-new-users-day">
                  <StatTile compact label={formatDay(day.date)} value={day.count} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section
        title="Runtime"
        description="App and Node versions, process uptime and the environment check summary without any values."
      >
        <div data-testid="system-runtime">
          <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-2 @min-[980px]:grid-cols-4">
            <div className="bg-bg p-4">
              <StatTile label="App version" value={runtime.appVersion} hint="package.json" />
            </div>
            <div className="bg-bg p-4">
              <StatTile label="Node version" value={runtime.nodeVersion} hint="Server process" />
            </div>
            <div className="bg-bg p-4">
              <StatTile
                label="Uptime"
                value={formatUptime(runtime.uptimeSeconds)}
                hint="Since process start"
              />
            </div>
            <div className="bg-bg p-4">
              <StatTile
                label="Env checks"
                value={runtime.env.ok ? "OK" : `${runtime.env.errors} error(s)`}
                hint={`${runtime.env.warnings} warning(s) · ${runtime.env.infos} info`}
              />
            </div>
          </div>
          <div className="mt-4">
            <p className="mb-1.5 text-[12px] font-medium text-text-muted">
              Environment check summary · values redacted
            </p>
            {runtime.env.issues.length === 0 ? (
              <EmptyState title="All environment checks passed." />
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                {runtime.env.issues.map((issue, index) => (
                  <li
                    key={`${issue.level}-${index}`}
                    className="flex flex-wrap items-start gap-2 px-3 py-2 text-[12px] leading-snug"
                  >
                    <Badge
                      className={cn(
                        "border",
                        issue.level === "error"
                          ? "border-danger/30 bg-danger/10 text-danger"
                          : issue.level === "warning"
                            ? "border-warning/30 bg-warning/10 text-warning"
                            : "",
                      )}
                    >
                      {statusLabel(issue.level)}
                    </Badge>
                    <span className="min-w-0 flex-1 break-words text-text">{issue.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Section>

      <Section
        title="Maintenance banner"
        description="Plain-text notice shown at the top of every Life OS page for all signed-in users."
      >
        <BannerForm initial={banner} reauth={reauth} />
      </Section>

      <Section
        title="Rate limits"
        description="Clear fixed-window rate-limit counters for an IP prefix, an email or every key. Destructive actions ask you to confirm it's you."
      >
        <RateLimitForm reauth={reauth} />
      </Section>

      <Section
        title="Sign-up & allowlist"
        description="View and override sign-up mode, MAX_USERS and the allowlist in system_settings. Environment values remain the defaults. Landing-page waitlist entries can be added to the allowlist here."
      >
        <SignupPolicyPanel
          mode={signup.mode}
          maxUsers={signup.maxUsers}
          allowedEmails={signup.allowedEmails}
          source={signup.source}
          overridden={signup.overridden}
          overridePresent={signup.overridePresent}
          envDefaults={signup.envDefaults}
          reauth={reauth}
        />
        <div className="mt-6 max-w-[720px]">
          <WaitlistPanel
            entries={waitlistEntries}
            allowedEmails={signup.allowedEmails}
            reauth={reauth}
          />
        </div>
      </Section>
    </Page>
  );
}
