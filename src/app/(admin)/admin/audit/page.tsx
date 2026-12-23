import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryAdminAudit } from "@/server/admin/audit";
import { requireSuperAdmin } from "@/server/admin/guard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Audit log" };

type SearchParams = {
  action?: string | string[];
  target?: string | string[];
  date?: string | string[];
  cursor?: string | string[];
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

function auditHref(filters: {
  action: string;
  target: string;
  date: string;
  cursor?: string | null;
}): string {
  const params = new URLSearchParams();
  if (filters.action) params.set("action", filters.action);
  if (filters.target) params.set("target", filters.target);
  if (filters.date) params.set("date", filters.date);
  if (filters.cursor) params.set("cursor", filters.cursor);
  const qs = params.toString();
  return qs ? `/admin/audit?${qs}` : "/admin/audit";
}

function actorLabel(actorId: string, adminId: string): string {
  return actorId === adminId ? "Owner" : `${actorId.slice(0, 8)}…`;
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const admin = await requireSuperAdmin();
  const raw = (await searchParams) ?? {};
  const action = first(raw.action).slice(0, 120);
  const target = first(raw.target).slice(0, 120);
  const date = first(raw.date).slice(0, 10);
  const cursor = first(raw.cursor) || null;
  const page = queryAdminAudit({ action, target, date, cursor });
  const hasFilters = Boolean(action || target || date);

  return (
    <Page width="dashboard">
      <PageHeader
        icon={ScrollText}
        title="Audit log"
        description="Append-only record of admin actions. Emails, tokens, amounts and long numbers are redacted."
      />

      <Section title="Search" description="Filter by action, target or day (IST).">
        <form
          method="get"
          action="/admin/audit"
          className="grid gap-3 @min-[620px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_170px_auto] @min-[620px]:items-end"
        >
          <div className="min-w-0 space-y-1">
            <label htmlFor="audit-action" className="block text-[12px] font-medium text-text-muted">
              Action
            </label>
            <Input
              id="audit-action"
              name="action"
              defaultValue={action}
              placeholder="e.g. user.disable"
              autoComplete="off"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor="audit-target" className="block text-[12px] font-medium text-text-muted">
              Target
            </label>
            <Input
              id="audit-target"
              name="target"
              defaultValue={target}
              placeholder="User id or type"
              autoComplete="off"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor="audit-date" className="block text-[12px] font-medium text-text-muted">
              Date
            </label>
            <Input id="audit-date" type="date" name="date" defaultValue={date} />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" variant="outline" size="sm">
              Search
            </Button>
            {hasFilters ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/audit">Clear</Link>
              </Button>
            ) : null}
          </div>
        </form>
      </Section>

      <Section
        title="Entries"
        description={`Newest first, 50 per page${page.rows.length > 0 ? ` · ${page.rows.length} shown` : ""}.`}
      >
        {page.rows.length === 0 ? (
          <div className="rounded-lg border border-border px-4 py-6 text-center text-[13px] text-text-muted">
            No audit entries match these filters.
          </div>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border border-border md:block">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      When
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Actor
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Action
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Target
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Detail
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {page.rows.map((row) => (
                    <tr key={row.id} className="align-top hover:bg-bg-subtle">
                      <td className="whitespace-nowrap px-3 py-2.5 text-[12px] tabular-nums text-text-muted">
                        {WHEN_FORMAT.format(row.createdAt)}
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2.5 text-[12px] text-text-muted"
                        title={row.actorId}
                      >
                        {actorLabel(row.actorId, admin.id)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium text-text">
                        {row.action}
                      </td>
                      <td className="px-3 py-2.5 text-[12px]">
                        <span className="text-text-muted">{row.targetType}</span>
                        {row.targetId ? (
                          <span className="ms-1.5 font-mono text-[11px] text-text">
                            {row.targetId}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.detailJson === "{}" ? (
                          <span className="text-[12px] text-text-muted">—</span>
                        ) : (
                          <span
                            className="block max-w-[320px] truncate font-mono text-[11px] text-text-muted"
                            title={row.detailJson}
                          >
                            {row.detailJson}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border md:hidden">
              {page.rows.map((row) => (
                <li key={row.id} className="px-3 py-3" data-testid="admin-audit-row">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-[13px] font-medium text-text">
                      {row.action}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-text-muted">
                      {WHEN_FORMAT.format(row.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-text-muted">
                    {actorLabel(row.actorId, admin.id)} · {row.targetType}
                    {row.targetId ? ` · ${row.targetId}` : ""}
                  </p>
                  {row.detailJson !== "{}" ? (
                    <p className="mt-1 break-all font-mono text-[11px] leading-snug text-text-muted">
                      {row.detailJson}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>

            {cursor || page.nextCursor ? (
              <div className="mt-4 flex items-center justify-between gap-3">
                {cursor ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={auditHref({ action, target, date })}>Newest</Link>
                  </Button>
                ) : (
                  <span />
                )}
                {page.nextCursor ? (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      rel="next"
                      href={auditHref({ action, target, date, cursor: page.nextCursor })}
                    >
                      Next page
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </Section>
    </Page>
  );
}
