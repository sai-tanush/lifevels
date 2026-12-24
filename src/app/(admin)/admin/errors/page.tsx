import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { ErrorFilters } from "@/components/admin/errors/error-filters";
import { ErrorStatusBadge } from "@/components/admin/errors/error-status-badge";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { requireSuperAdmin } from "@/server/admin/guard";
import {
  countAdminErrors,
  listAdminErrors,
  parseErrorRange,
  parseErrorSource,
  parseErrorStatus,
} from "@/server/admin/errors/queries";
import { ERROR_SOURCE_LABELS, type ErrorSource } from "@/server/admin/errors/record";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Errors" };

type SearchParams = {
  status?: string | string[];
  source?: string | string[];
  range?: string | string[];
};

const WHEN_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function first(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

function sourceLabel(source: string): string {
  return ERROR_SOURCE_LABELS[source as ErrorSource] ?? source;
}

export default async function AdminErrorsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireSuperAdmin();
  const raw = (await searchParams) ?? {};
  const status = parseErrorStatus(first(raw.status));
  const source = parseErrorSource(first(raw.source));
  const range = parseErrorRange(first(raw.range));
  const rows = listAdminErrors({ status, source, range });
  const counts = countAdminErrors();
  const hasFilters = status !== "all" || source !== "all" || range !== "all";

  return (
    <Page width="dashboard">
      <PageHeader
        icon={AlertTriangle}
        title="Errors"
        description="Grouped application errors with redacted messages and stacks. Metadata only — never raw user content or secrets."
      />

      <Section title="At a glance" description="Grouped errors by status.">
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-4">
          <div className="bg-bg p-4" data-testid="admin-errors-open">
            <StatTile label="Open" value={counts.open} hint="Need review" />
          </div>
          <div className="bg-bg p-4" data-testid="admin-errors-resolved">
            <StatTile label="Resolved" value={counts.resolved} hint="Kept 30 days" />
          </div>
          <div className="bg-bg p-4" data-testid="admin-errors-ignored">
            <StatTile label="Ignored" value={counts.ignored} hint="Suppressed from triage" />
          </div>
          <div className="bg-bg p-4" data-testid="admin-errors-total">
            <StatTile label="Total grouped" value={counts.total} hint="By fingerprint" />
          </div>
        </div>
      </Section>

      <Section title="Filter" description="Status, source and when the error was last seen.">
        <ErrorFilters status={status} source={source} range={range} />
      </Section>

      <Section
        title="Reported errors"
        description={`Newest activity first · up to 200 groups${hasFilters ? " · filtered" : ""}.`}
      >
        {rows.length === 0 ? (
          <EmptyState
            title={hasFilters ? "No errors match these filters." : "No errors recorded yet."}
            description="Client errors and server failures appear here after redaction and grouping."
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <div className="hidden grid-cols-[minmax(0,2.4fr)_110px_110px_64px_72px_150px] gap-x-3 border-b border-border bg-bg-subtle px-3 py-2 text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted @min-[760px]:grid">
              <span>Error</span>
              <span>Source</span>
              <span>Status</span>
              <span className="text-right">Count</span>
              <span className="text-right">Users</span>
              <span className="text-right">Last seen</span>
            </div>
            <ul className="divide-y divide-border">
              {rows.map((row) => (
                <li key={row.id} data-testid="admin-error-row">
                  <Link
                    href={`/admin/errors/${row.id}`}
                    className="block px-3 py-3 transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 @min-[760px]:grid-cols-[minmax(0,2.4fr)_110px_110px_64px_72px_150px] @min-[760px]:items-center">
                      <div className="col-start-1 row-start-1 min-w-0">
                        <div className="flex min-w-0 items-baseline gap-2">
                          <span className="truncate text-[13px] font-medium text-text">
                            {row.name}
                          </span>
                        </div>
                        <p
                          className="mt-0.5 line-clamp-2 break-words text-[12px] leading-snug text-text-muted"
                          data-testid="admin-error-message"
                        >
                          {row.messageRedacted}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-text-muted @min-[760px]:hidden">
                          <span>{sourceLabel(row.source)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.count} occurrences</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.affectedUsers} users</span>
                          <span aria-hidden="true">·</span>
                          <span>{WHEN_FORMAT.format(row.lastSeen)}</span>
                        </p>
                      </div>
                      <div className="col-start-2 row-start-1 whitespace-nowrap text-right @min-[760px]:col-start-3 @min-[760px]:row-start-1 @min-[760px]:text-left">
                        <ErrorStatusBadge status={row.status} regressed={row.regressed} />
                      </div>
                      <div className="hidden text-[12px] text-text-muted @min-[760px]:col-start-2 @min-[760px]:row-start-1 @min-[760px]:block">
                        <span data-testid="admin-error-source">{sourceLabel(row.source)}</span>
                      </div>
                      <div className="hidden text-right text-[12px] tabular-nums text-text @min-[760px]:col-start-4 @min-[760px]:row-start-1 @min-[760px]:block">
                        <span data-testid="admin-error-count">{row.count}</span>
                      </div>
                      <div className="hidden text-right text-[12px] tabular-nums text-text-muted @min-[760px]:col-start-5 @min-[760px]:row-start-1 @min-[760px]:block">
                        <span data-testid="admin-error-users">{row.affectedUsers}</span>
                      </div>
                      <div className="hidden text-right text-[12px] tabular-nums text-text-muted @min-[760px]:col-start-6 @min-[760px]:row-start-1 @min-[760px]:block">
                        <span data-testid="admin-error-last-seen">
                          {WHEN_FORMAT.format(row.lastSeen)}
                        </span>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    </Page>
  );
}
