import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Users } from "lucide-react";
import { UserUsage } from "@/components/admin/activity/user-usage";
import { AgentControls } from "@/components/admin/users/agent-controls";
import { CancelScheduledDeletionControl } from "@/components/admin/users/cancel-deletion-control";
import { DeleteUserControl } from "@/components/admin/users/delete-user-control";
import { DeletionScheduledChip } from "@/components/admin/users/deletion-scheduled-chip";
import {
  emailStatusLabel,
  emailTemplateLabel,
  formatCount,
  formatIstDate,
  formatIstDateTime,
  formatRelative,
  LOGIN_METHOD_LABELS,
  LOGIN_REASON_LABELS,
} from "@/components/admin/users/format";
import { TokenControls, type TokenControlRow } from "@/components/admin/users/token-controls";
import { UserAccessControls } from "@/components/admin/users/user-access-controls";
import { AuditDetail } from "@/components/admin/audit/audit-detail";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader, PropertyRow } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { Button } from "@/components/ui/button";
import { requireSuperAdmin } from "@/server/admin/guard";
import { requireRecentAuth } from "@/server/admin/recent-auth";
import { formatDbSize } from "@/server/admin/users/db-size";
import { SIGN_IN_METHOD_LABELS } from "@/server/admin/users/methods";
import { getUserDetail } from "@/server/admin/users/queries";
import { hasPasswordCredential } from "@/server/system/credentials";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "User" };

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireSuperAdmin();
  const { id } = await params;
  const detail = getUserDetail(id);
  if (!detail) notFound();

  const now = new Date();
  const hasRecentAuth = await requireRecentAuth(admin.id);
  const adminHasPassword = hasPasswordCredential(admin.id);
  const displayName = detail.name?.trim() || detail.email;

  const tokenRows: TokenControlRow[] = detail.tokens.map((token) => ({
    id: token.id,
    name: token.name,
    prefix: token.prefix,
    scopes: token.scopes,
    autoApply: token.autoApply,
    createdAtLabel: formatIstDate(token.createdAt),
    lastUsedLabel: token.lastUsedAt ? formatIstDateTime(token.lastUsedAt) : "Never",
    status: token.revokedAt ? "revoked" : token.active ? "active" : "expired",
  }));

  return (
    <Page width="dashboard">
      <PageHeader
        icon={Users}
        title={displayName}
        description="Account metadata only. This view never opens the user's database."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/users">
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              All users
            </Link>
          </Button>
        }
      />

      <Section title="Profile" description="Identity, status and sign-in metadata.">
        <div className="grid gap-x-8 gap-y-1 @min-[900px]:grid-cols-2">
          <PropertyRow label="Email">
            <span className="break-all font-medium text-text" data-testid="admin-user-email">
              {detail.email}
            </span>
          </PropertyRow>
          <PropertyRow label="Name">
            <span className="break-words">{detail.name?.trim() || "—"}</span>
          </PropertyRow>
          <PropertyRow label="User ID">
            <span className="break-all font-mono text-[12px] text-text-muted">{detail.id}</span>
          </PropertyRow>
          <PropertyRow label="Role">
            <span className="capitalize">{detail.role}</span>
          </PropertyRow>
          <PropertyRow label="Status">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span
                data-testid="admin-user-status"
                className={
                  detail.status === "active"
                    ? "font-medium text-success"
                    : "font-medium text-danger"
                }
              >
                {detail.status === "active" ? "Active" : "Disabled"}
              </span>
              {detail.deletionScheduledAt ? (
                <DeletionScheduledChip
                  date={detail.deletionScheduledAt}
                  testId="admin-user-deletion-scheduled"
                />
              ) : null}
            </span>
          </PropertyRow>
          <PropertyRow label="Created">
            <span className="tabular-nums">{formatIstDateTime(detail.createdAt)}</span>
          </PropertyRow>
          <PropertyRow label="Sign-in methods">
            <span data-testid="admin-user-methods">{SIGN_IN_METHOD_LABELS[detail.methods]}</span>
          </PropertyRow>
          <PropertyRow label="Email verified">
            <span data-testid="admin-user-verified" className="tabular-nums">
              {detail.emailVerifiedAt ? formatIstDateTime(detail.emailVerifiedAt) : "Not verified"}
            </span>
          </PropertyRow>
          <PropertyRow label="Session version">
            <span className="tabular-nums" data-testid="admin-user-session-version">
              {detail.sessionVersion}
            </span>
          </PropertyRow>
          <PropertyRow label="DB size">
            <span className="tabular-nums" data-testid="admin-user-db-size">
              {formatDbSize(detail.dbSize)}
            </span>
          </PropertyRow>
          <PropertyRow label="Last seen">
            <span className="tabular-nums" data-testid="admin-user-last-seen">
              {detail.presence
                ? `${detail.presence.online ? "Online now" : formatRelative(detail.presence.lastSeenAt, now)} · ${detail.presence.area} · ${detail.presence.device === "mobile" ? "Mobile" : "Desktop"}`
                : detail.lastLoginAt
                  ? formatRelative(detail.lastLoginAt, now)
                  : "Never seen"}
            </span>
          </PropertyRow>
          <PropertyRow label="Last login">
            <span className="tabular-nums">
              {detail.lastLoginAt ? formatIstDateTime(detail.lastLoginAt) : "—"}
            </span>
          </PropertyRow>
        </div>
      </Section>

      <UserUsage userId={detail.id} />

      <Section
        title="Access controls"
        description="Sign-in, sessions and account emails. Every change is audited and asks you to confirm first."
      >
        <UserAccessControls
          userId={detail.id}
          email={detail.email}
          status={detail.status}
          verified={detail.emailVerifiedAt !== null}
          verifiedDateLabel={formatIstDateTime(detail.emailVerifiedAt)}
          hasPassword={detail.hasPassword}
        />
      </Section>

      <Section
        title="Agent controls"
        description="Per-user overrides kept in the system database. Changes apply on the user's next agent call."
      >
        <AgentControls
          userId={detail.id}
          email={detail.email}
          autoApplyOff={detail.agentControls.autoApplyOff}
          dailyCap={detail.agentControls.dailyCap}
        />
      </Section>

      <Section
        title="API tokens"
        description="Prefixes and last use only. Token hashes are never shown or exported."
      >
        <TokenControls userId={detail.id} email={detail.email} tokens={tokenRows} />
      </Section>

      <Section
        title="Email history"
        description="Queued and sent transactional emails. Variables are never shown."
      >
        {detail.emailHistory.length === 0 ? (
          <EmptyState title="No emails have been queued for this user." />
        ) : (
          <ul
            className="divide-y divide-border overflow-hidden rounded-lg border border-border"
            data-testid="admin-email-history"
          >
            {detail.emailHistory.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2.5"
              >
                <span className="text-[13px] font-medium text-text">
                  {emailTemplateLabel(item.template)}
                </span>
                <span className="text-[12px] tabular-nums text-text-muted">
                  {emailStatusLabel(item.status)} · queued {formatIstDateTime(item.createdAt)}
                  {item.sentAt ? ` · sent ${formatIstDateTime(item.sentAt)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Recent sign-in attempts"
        description="From login events: masked email, method, outcome, browser family and truncated network."
      >
        {detail.loginEvents.length === 0 ? (
          <EmptyState title="No sign-in attempts recorded yet." />
        ) : (
          <ul
            className="divide-y divide-border overflow-hidden rounded-lg border border-border"
            data-testid="admin-login-events"
          >
            {detail.loginEvents.map((event) => (
              <li key={event.id} className="px-3 py-2.5" data-testid="admin-login-event">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                    <span className="font-medium text-text">
                      {LOGIN_METHOD_LABELS[event.method]}
                    </span>
                    <span className={event.success ? "text-success" : "text-danger"}>
                      {event.success ? "Signed in" : LOGIN_REASON_LABELS[event.reason]}
                    </span>
                  </span>
                  <span className="text-[12px] tabular-nums text-text-muted">
                    {formatIstDateTime(event.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-text-muted">
                  {event.emailMasked} · {event.uaFamily}
                  {event.ipTrunc ? ` · ${event.ipTrunc}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Agent usage"
        description="Counters from the system agent_runs table. Empty until the agent is used."
      >
        {detail.agentCounters.totalRuns === 0 ? (
          <EmptyState
            title="No agent runs recorded yet."
            description="Usage counters appear here once the agent runs; later phases fill these tables."
          />
        ) : (
          <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-2 @min-[980px]:grid-cols-5">
            <div className="bg-bg p-4">
              <StatTile
                label="Total runs"
                value={formatCount(detail.agentCounters.totalRuns)}
                hint="All recorded agent runs"
              />
            </div>
            <div className="bg-bg p-4">
              <StatTile
                label="Runs · 7 days"
                value={formatCount(detail.agentCounters.runsLast7Days)}
                hint="Recent activity"
              />
            </div>
            <div className="bg-bg p-4">
              <StatTile
                label="Auto-applied"
                value={formatCount(detail.agentCounters.autoApplied)}
                hint="Changes applied without asking"
              />
            </div>
            <div className="bg-bg p-4">
              <StatTile
                label="Tokens in / out"
                value={`${formatCount(detail.agentCounters.tokensIn)} / ${formatCount(detail.agentCounters.tokensOut)}`}
                hint="Prompt and reply tokens"
              />
            </div>
            <div className="bg-bg p-4">
              <StatTile
                label="Last run"
                value={
                  detail.agentCounters.lastRunAt
                    ? formatRelative(detail.agentCounters.lastRunAt, now)
                    : "—"
                }
                hint={
                  detail.agentCounters.lastRunAt
                    ? formatIstDateTime(detail.agentCounters.lastRunAt)
                    : undefined
                }
              />
            </div>
          </div>
        )}
      </Section>

      <Section
        title="Admin audit entries"
        description="Append-only record of administrative actions for this user."
      >
        {detail.auditEntries.length === 0 ? (
          <EmptyState title="No admin actions recorded for this user yet." />
        ) : (
          <ul
            className="divide-y divide-border overflow-hidden rounded-lg border border-border"
            data-testid="admin-user-audit"
          >
            {detail.auditEntries.map((entry) => (
              <li key={entry.id} className="px-3 py-2.5" data-testid="admin-user-audit-entry">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-[13px] font-medium text-text">{entry.action}</span>
                  <span className="text-[12px] tabular-nums text-text-muted">
                    {formatIstDateTime(entry.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-text-muted">
                  By {entry.actorId === admin.id ? "Owner" : `${entry.actorId.slice(0, 8)}…`}
                </p>
                {entry.detailJson !== "{}" ? (
                  <div className="mt-1.5">
                    <AuditDetail detailJson={entry.detailJson} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {detail.deletionScheduledAt ? (
        <Section
          title="Scheduled deletion"
          description="Permanent removal is scheduled after the 24-hour cooling-off. Cancel to keep the account."
        >
          <div className="space-y-3">
            <p className="max-w-[640px] text-[13px] leading-relaxed text-text-muted">
              Deletion is scheduled for {formatIstDateTime(detail.deletionScheduledAt)}. Signing in
              before then cancels it automatically.
            </p>
            {detail.id !== admin.id ? (
              <CancelScheduledDeletionControl
                userId={detail.id}
                email={detail.email}
                hasPassword={adminHasPassword}
                hasRecentAuth={hasRecentAuth}
              />
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section
        title="Delete user"
        description="Permanent removal. Requires recent auth and typing the account email."
      >
        <DeleteUserControl
          userId={detail.id}
          email={detail.email}
          displayName={displayName}
          hasPassword={adminHasPassword}
          hasRecentAuth={hasRecentAuth}
        />
      </Section>
    </Page>
  );
}
