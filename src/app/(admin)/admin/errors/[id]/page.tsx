import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { ErrorActions } from "@/components/admin/errors/error-actions";
import { ErrorSparkline } from "@/components/admin/errors/error-sparkline";
import { ErrorStatusBadge } from "@/components/admin/errors/error-status-badge";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader, PropertyRow } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireSuperAdmin } from "@/server/admin/guard";
import { getAdminErrorDetail } from "@/server/admin/errors/queries";
import { ERROR_SOURCE_LABELS, type ErrorSource } from "@/server/admin/errors/record";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Error detail" };

const WHEN_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function sourceLabel(source: string): string {
  return ERROR_SOURCE_LABELS[source as ErrorSource] ?? source;
}

export default async function AdminErrorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSuperAdmin();
  const { id } = await params;
  const detail = getAdminErrorDetail(id);
  if (!detail) notFound();

  const { error, affectedUsers, sparkline, hitsRecorded, sparkedCount } = detail;

  return (
    <Page width="dashboard">
      <PageHeader
        icon={AlertTriangle}
        title={error.name}
        description="Redacted application error record. Messages and stacks were scrubbed before storage."
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/errors">Back to errors</Link>
          </Button>
        }
      />

      {error.regressed ? (
        <div
          role="status"
          data-testid="admin-error-regressed"
          className="mb-6 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-[13px] leading-relaxed text-danger"
        >
          Regressed — this error recurred after it was resolved
          {error.resolvedAt ? ` on ${WHEN_FORMAT.format(error.resolvedAt)}` : ""}.
        </div>
      ) : null}

      <Section title="Summary" description="Grouped by fingerprint; counts cover every occurrence.">
        <div className="space-y-1.5 rounded-lg border border-border p-3 md:p-4">
          <PropertyRow label="Status">
            <div className="flex flex-wrap items-center gap-2">
              <ErrorStatusBadge status={error.status} regressed={error.regressed} />
              {error.regressed ? (
                <span className="text-[12px] text-danger">Regressed</span>
              ) : null}
            </div>
          </PropertyRow>
          <PropertyRow label="Source">
            <span data-testid="admin-error-source">{sourceLabel(error.source)}</span>
          </PropertyRow>
          <PropertyRow label="Fingerprint">
            <code
              className="break-all font-mono text-[11px] text-text-muted"
              data-testid="admin-error-fingerprint"
            >
              {error.fingerprint}
            </code>
          </PropertyRow>
          <PropertyRow label="First seen">
            <span className="tabular-nums" data-testid="admin-error-first-seen">
              {WHEN_FORMAT.format(error.firstSeen)}
            </span>
          </PropertyRow>
          <PropertyRow label="Last seen">
            <span className="tabular-nums" data-testid="admin-error-last-seen">
              {WHEN_FORMAT.format(error.lastSeen)}
            </span>
          </PropertyRow>
          {error.resolvedAt ? (
            <PropertyRow label="Resolved at">
              <span className="tabular-nums">
                {WHEN_FORMAT.format(error.resolvedAt)}
                {error.regressed ? " · regressed" : ""}
              </span>
            </PropertyRow>
          ) : null}
          <PropertyRow label="Occurrences">
            <span className="tabular-nums" data-testid="admin-error-count">
              {error.count}
            </span>
          </PropertyRow>
          <PropertyRow label="Affected users">
            <span className="tabular-nums" data-testid="admin-error-users">
              {error.affectedUsers}
            </span>
          </PropertyRow>
        </div>
      </Section>

      <Section
        title="Status actions"
        description="Resolve, ignore or reopen this group. Every change is written to the audit log."
      >
        <ErrorActions id={error.id} status={error.status} />
      </Section>

      <Section title="Message" description="Redacted before it was stored.">
        <pre
          data-testid="admin-error-message"
          className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-bg-subtle p-3 font-mono text-[12px] leading-relaxed text-text"
        >
          {error.messageRedacted}
        </pre>
      </Section>

      <Section
        title="Stack"
        description="Route and stack trace with emails, tokens, amounts and query strings redacted."
      >
        <pre
          data-testid="admin-error-stack"
          className="max-h-[360px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-bg-subtle p-3 font-mono text-[11px] leading-relaxed text-text-muted"
        >
          {error.stackRedacted || "No stack captured."}
        </pre>
      </Section>

      <Section
        title="Occurrences"
        description={`Hourly buckets from recorded hits (up to ${hitsRecorded} recorded hits).`}
      >
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          <ErrorSparkline buckets={sparkline} />
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
            <Badge>
              <span className="tabular-nums text-text" data-testid="admin-error-sparked-count">
                {sparkedCount}
              </span>
              <span>in the last 24 h</span>
            </Badge>
            <Badge>
              <span className="tabular-nums text-text">{hitsRecorded}</span>
              <span>hits recorded</span>
            </Badge>
          </div>
        </div>
      </Section>

      <Section
        title="Affected users"
        description="Masked emails, newest hit first. Open a user to view their admin detail."
      >
        {affectedUsers.length === 0 ? (
          <EmptyState
            title="No signed-in users recorded."
            description="This error was reported anonymously or before sign-in."
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {affectedUsers.map((user) => (
              <li key={user.userId} data-testid="admin-error-affected-user">
                <Link
                  href={`/admin/users/${user.userId}`}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-[13px] transition-colors duration-150 ease-out hover:bg-bg-subtle"
                >
                  <span className="truncate text-text">{user.maskedEmail}</span>
                  <span className="shrink-0 text-[12px] text-text-muted">View user</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Page>
  );
}
