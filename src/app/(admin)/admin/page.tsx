import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { getAdminOverview } from "@/server/admin/overview";
import { requireSuperAdmin } from "@/server/admin/guard";
import type { LoginReason } from "@/server/system/schema";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Overview" };

const REASON_LABELS: Record<LoginReason, string> = {
  ok: "OK",
  wrong_password: "Wrong password",
  unverified: "Email unverified",
  disabled: "Account disabled",
  rate_limited: "Rate limited",
  not_allowed: "Not allowed",
  failed: "Failed",
};

function minutesAgo(date: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000));
}

function seenLabel(date: Date, now: Date): string {
  const minutes = minutesAgo(date, now);
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 min ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? "1 h ago" : `${hours} h ago`;
}

export default async function AdminOverviewPage() {
  await requireSuperAdmin();
  const data = getAdminOverview();
  const now = data.generatedAt;

  return (
    <Page width="dashboard">
      <PageHeader
        icon={ShieldCheck}
        title="Overview"
        description="Who is using Planvell right now. Metadata only — never user content."
      />

      <Section title="At a glance" description="Live counts from the system database.">
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-2 @min-[980px]:grid-cols-4">
          <div className="bg-bg p-4" data-testid="admin-stat-total-users">
            <StatTile
              label="Total users"
              value={data.totalUsers}
              hint="Accounts in the system"
            />
          </div>
          <div className="bg-bg p-4" data-testid="admin-stat-active-now">
            <StatTile
              label="Active now"
              value={data.activeNow}
              hint="Seen in the last 5 minutes"
            />
          </div>
          <div className="bg-bg p-4" data-testid="admin-stat-signups">
            <StatTile
              label="Signups · 7 days"
              value={data.signupsLast7Days}
              hint="New accounts this week"
            />
          </div>
          <div className="bg-bg p-4" data-testid="admin-stat-failed">
            <StatTile
              label="Failed sign-ins · 24 h"
              value={data.failedSignInsLast24h}
              hint="Wrong credentials or refused"
            />
            {data.recentFailedSignIns.length > 0 ? (
              <ul className="mt-2.5 space-y-1" data-testid="admin-failed-signins">
                {data.recentFailedSignIns.slice(0, 5).map((row) => (
                  <li
                    key={row.id}
                    data-testid="admin-failed-signin-row"
                    title={`${row.emailMasked} · ${REASON_LABELS[row.reason]} · ${seenLabel(row.createdAt, now)}`}
                    className="flex items-baseline justify-between gap-2 text-[12px] leading-snug"
                  >
                    <span className="min-w-0 truncate text-text">{row.emailMasked}</span>
                    <span className="shrink-0 text-text-muted">
                      {REASON_LABELS[row.reason]}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </Section>

      <Section
        title="Online now"
        description="Active in the last 5 minutes, by area and device class."
        action={
          <Link
            href="/admin/audit"
            className="text-[12px] text-text-muted underline-offset-2 hover:text-text hover:underline"
          >
            Audit log
          </Link>
        }
      >
        {data.onlineUsers.length === 0 ? (
          <EmptyState title="No one is online right now." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_100px_110px] gap-3 border-b border-border bg-bg-subtle px-3 py-2 text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted md:grid">
              <span>User</span>
              <span>Area</span>
              <span>Device</span>
              <span className="text-right">Seen</span>
            </div>
            <ul className="divide-y divide-border">
              {data.onlineUsers.map((row) => (
                <li
                  key={row.userId}
                  data-testid="admin-online-user"
                  className="px-3 py-2.5 text-[13px]"
                >
                  <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_100px_110px] items-center gap-3 md:grid">
                    <span className="truncate font-medium text-text">{row.maskedEmail}</span>
                    <span className="truncate text-text-muted">{row.area}</span>
                    <span className="text-[12px] text-text-muted">
                      {row.device === "mobile" ? "Mobile" : "Desktop"}
                    </span>
                    <span className="text-right text-[12px] tabular-nums text-text-muted">
                      {seenLabel(row.lastSeenAt, now)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 md:hidden">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-text">{row.maskedEmail}</p>
                      <p className="mt-0.5 truncate text-[12px] text-text-muted">
                        {row.area} · {row.device === "mobile" ? "Mobile" : "Desktop"}
                      </p>
                    </div>
                    <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                      {seenLabel(row.lastSeenAt, now)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    </Page>
  );
}
