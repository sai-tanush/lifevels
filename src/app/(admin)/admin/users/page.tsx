import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { requireSuperAdmin } from "@/server/admin/guard";
import { formatDbSize } from "@/server/admin/users/db-size";
import { SIGN_IN_METHOD_LABELS } from "@/server/admin/users/methods";
import { listAdminUsers, type AdminUserListRow, type UserSort } from "@/server/admin/users/queries";
import { DeletionScheduledChip } from "@/components/admin/users/deletion-scheduled-chip";
import { formatIstDate, formatRelative } from "@/components/admin/users/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Users" };

type RawSearchParams = Record<string, string | string[] | undefined>;

type Filters = {
  q: string;
  status: string;
  role: string;
  method: string;
  verified: string;
  lastSeen: string;
  sort: UserSort;
};

function first(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

function readFilters(raw: RawSearchParams): Filters {
  const sortRaw = first(raw.sort);
  return {
    q: first(raw.q).trim().slice(0, 200),
    status:
      first(raw.status) === "active" || first(raw.status) === "disabled" ? first(raw.status) : "",
    role: first(raw.role) === "owner" || first(raw.role) === "member" ? first(raw.role) : "",
    method:
      first(raw.method) === "google" ||
      first(raw.method) === "password" ||
      first(raw.method) === "both"
        ? first(raw.method)
        : "",
    verified:
      first(raw.verified) === "yes" || first(raw.verified) === "no" ? first(raw.verified) : "",
    lastSeen: ["24h", "7d", "30d", "never"].includes(first(raw.lastSeen))
      ? first(raw.lastSeen)
      : "",
    sort: sortRaw === "lastSeen" || sortRaw === "dbSize" ? sortRaw : "created",
  };
}

function usersHref(filters: Filters, cursor?: string | null): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.role) params.set("role", filters.role);
  if (filters.method) params.set("method", filters.method);
  if (filters.verified) params.set("verified", filters.verified);
  if (filters.lastSeen) params.set("lastSeen", filters.lastSeen);
  if (filters.sort !== "created") params.set("sort", filters.sort);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return qs ? `/admin/users?${qs}` : "/admin/users";
}

function hasAnyFilter(filters: Filters): boolean {
  return Boolean(
    filters.q ||
    filters.status ||
    filters.role ||
    filters.method ||
    filters.verified ||
    filters.lastSeen ||
    filters.sort !== "created",
  );
}

function StatusLabel({ status }: { status: AdminUserListRow["status"] }) {
  return (
    <span
      className={
        status === "active"
          ? "inline-flex items-center rounded-[4px] bg-bg-muted px-1.5 py-0.5 text-[11px] font-medium text-text"
          : "inline-flex items-center rounded-[4px] bg-bg-muted px-1.5 py-0.5 text-[11px] font-medium text-danger"
      }
    >
      {status === "active" ? "Active" : "Disabled"}
    </span>
  );
}

function LastSeenCell({ row, now }: { row: AdminUserListRow; now: Date }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="tabular-nums">{formatRelative(row.lastSeenAt, now)}</span>
      {row.online ? <span className="text-[11px] font-medium text-success">Online</span> : null}
      {row.area ? <span className="text-[11px] text-text-muted">· {row.area}</span> : null}
    </span>
  );
}

function UserRowLink({ row }: { row: AdminUserListRow }) {
  return (
    <Link
      href={`/admin/users/${row.id}`}
      className="font-medium text-text underline-offset-2 hover:text-accent-text hover:underline"
      data-testid="admin-user-link"
    >
      {row.maskedEmail}
    </Link>
  );
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireSuperAdmin();
  const raw = (await searchParams) ?? {};
  const filters = readFilters(raw);
  const cursor = first(raw.cursor).slice(0, 500) || null;
  const deleted = first(raw.deleted) === "1";
  const now = new Date();
  const page = listAdminUsers({
    q: filters.q,
    status: filters.status,
    role: filters.role,
    method: filters.method,
    verified: filters.verified,
    lastSeen: filters.lastSeen,
    sort: filters.sort,
    cursor,
    now,
  });
  const activeFilters = hasAnyFilter(filters);

  return (
    <Page width="dashboard">
      <PageHeader
        icon={Users}
        title="Users"
        description="Accounts, status, sign-in methods and database size. Metadata only — this view never opens a user's database."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/audit">Audit log</Link>
          </Button>
        }
      />

      {deleted ? (
        <p
          role="status"
          data-testid="admin-user-deleted"
          className="mb-5 rounded-md border border-border bg-bg-subtle px-3 py-2 text-[13px] text-text"
        >
          User deleted. The account and its database file are gone, and the confirmation email is
          queued.
        </p>
      ) : null}

      <Section
        title="Find people"
        description="Search by name or email, then narrow by account metadata."
      >
        <form
          method="get"
          action="/admin/users"
          className="grid gap-3 @min-[560px]:grid-cols-2 @min-[900px]:grid-cols-4"
        >
          <div className="min-w-0 space-y-1 @min-[560px]:col-span-2">
            <label
              htmlFor="admin-users-q"
              className="block text-[12px] font-medium text-text-muted"
            >
              Search name or email
            </label>
            <Input
              id="admin-users-q"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder="e.g. jane@example.com"
              autoComplete="off"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="admin-users-status"
              className="block text-[12px] font-medium text-text-muted"
            >
              Status
            </label>
            <NativeSelect id="admin-users-status" name="status" defaultValue={filters.status}>
              <option value="">Any status</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="admin-users-role"
              className="block text-[12px] font-medium text-text-muted"
            >
              Role
            </label>
            <NativeSelect id="admin-users-role" name="role" defaultValue={filters.role}>
              <option value="">Any role</option>
              <option value="owner">Owner</option>
              <option value="member">Member</option>
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="admin-users-method"
              className="block text-[12px] font-medium text-text-muted"
            >
              Sign-in method
            </label>
            <NativeSelect id="admin-users-method" name="method" defaultValue={filters.method}>
              <option value="">Any method</option>
              <option value="google">Google</option>
              <option value="password">Password</option>
              <option value="both">Google + password</option>
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="admin-users-verified"
              className="block text-[12px] font-medium text-text-muted"
            >
              Email verified
            </label>
            <NativeSelect id="admin-users-verified" name="verified" defaultValue={filters.verified}>
              <option value="">Any</option>
              <option value="yes">Verified</option>
              <option value="no">Not verified</option>
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="admin-users-last-seen"
              className="block text-[12px] font-medium text-text-muted"
            >
              Last seen
            </label>
            <NativeSelect
              id="admin-users-last-seen"
              name="lastSeen"
              defaultValue={filters.lastSeen}
            >
              <option value="">Any time</option>
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="never">Never seen</option>
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="admin-users-sort"
              className="block text-[12px] font-medium text-text-muted"
            >
              Sort by
            </label>
            <NativeSelect id="admin-users-sort" name="sort" defaultValue={filters.sort}>
              <option value="created">Newest account</option>
              <option value="lastSeen">Last seen</option>
              <option value="dbSize">Database size</option>
            </NativeSelect>
          </div>
          <div className="flex items-end gap-2 @min-[560px]:col-span-2 @min-[900px]:col-span-4">
            <Button type="submit" variant="outline" size="sm" data-testid="admin-users-apply">
              Apply
            </Button>
            {activeFilters ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/users">Clear filters</Link>
              </Button>
            ) : null}
            <span className="ms-auto text-[12px] tabular-nums text-text-muted">
              {page.total} user{page.total === 1 ? "" : "s"}
              {activeFilters ? " match" : " total"}
            </span>
          </div>
        </form>
      </Section>

      <Section
        title="Accounts"
        description={`25 per page · sorted by ${
          filters.sort === "lastSeen"
            ? "last seen"
            : filters.sort === "dbSize"
              ? "database size"
              : "newest account"
        }${page.rows.length > 0 ? ` · ${page.rows.length} shown` : ""}.`}
      >
        {page.rows.length === 0 ? (
          <EmptyState
            title="No users match these filters."
            description={
              activeFilters
                ? "Try a broader search or clear the filters."
                : "Accounts appear here after the first sign-up."
            }
            action={
              activeFilters ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/users">Clear filters</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border border-border xl:block">
              <div
                className="overflow-x-auto"
                tabIndex={0}
                role="region"
                aria-label="Users table (scrollable)"
              >
                <table className="w-full text-left text-[12px]" aria-label="Users">
                  <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Email
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Name
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Verified
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Methods
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Last seen
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Created
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        DB size
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {page.rows.map((row) => (
                      <tr
                        key={row.id}
                        className="align-middle hover:bg-bg-subtle"
                        data-testid="admin-user-row"
                      >
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <UserRowLink row={row} />
                        </td>
                        <td
                          className="max-w-[140px] truncate px-3 py-2.5 text-text"
                          title={row.name ?? undefined}
                        >
                          {row.name?.trim() || "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className="inline-flex flex-wrap items-center gap-1">
                            <StatusLabel status={row.status} />
                            {row.deletionScheduledAt ? (
                              <DeletionScheduledChip date={row.deletionScheduledAt} />
                            ) : null}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-text-muted">
                          {row.verified ? "Yes" : "No"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-text-muted">
                          {SIGN_IN_METHOD_LABELS[row.methods]}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-text-muted">
                          <LastSeenCell row={row} now={now} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-text-muted">
                          {formatIstDate(row.createdAt)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-text-muted">
                          {formatDbSize(row.dbSize)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border xl:hidden">
              {page.rows.map((row) => (
                <li key={row.id} className="px-3 py-3" data-testid="admin-user-row-mobile">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                    <UserRowLink row={row} />
                    <span className="inline-flex flex-wrap items-center gap-1">
                      <StatusLabel status={row.status} />
                      {row.deletionScheduledAt ? (
                        <DeletionScheduledChip date={row.deletionScheduledAt} />
                      ) : null}
                    </span>
                  </div>
                  <p
                    className="mt-0.5 truncate text-[12px] text-text-muted"
                    title={row.name ?? undefined}
                  >
                    {row.name?.trim() || "No name"}
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
                    <div className="min-w-0">
                      <dt className="text-[11px] uppercase tracking-[0.04em] text-text-muted">
                        Verified
                      </dt>
                      <dd className="text-text">{row.verified ? "Yes" : "No"}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] uppercase tracking-[0.04em] text-text-muted">
                        Methods
                      </dt>
                      <dd className="text-text">{SIGN_IN_METHOD_LABELS[row.methods]}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] uppercase tracking-[0.04em] text-text-muted">
                        Last seen
                      </dt>
                      <dd className="text-text">
                        <LastSeenCell row={row} now={now} />
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] uppercase tracking-[0.04em] text-text-muted">
                        Created
                      </dt>
                      <dd className="tabular-nums text-text">{formatIstDate(row.createdAt)}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] uppercase tracking-[0.04em] text-text-muted">
                        DB size
                      </dt>
                      <dd className="tabular-nums text-text">{formatDbSize(row.dbSize)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>

            {cursor || page.nextCursor ? (
              <div className="mt-4 flex items-center justify-between gap-3">
                {cursor ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={usersHref(filters)}>Newest</Link>
                  </Button>
                ) : (
                  <span />
                )}
                {page.nextCursor ? (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      rel="next"
                      data-testid="admin-users-next"
                      href={usersHref(filters, page.nextCursor)}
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
