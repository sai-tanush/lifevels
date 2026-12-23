import type { Metadata } from "next";
import Link from "next/link";
import { Bot } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { AgentKillSwitch } from "@/components/admin/agent/agent-kill-switch";
import { AgentRunsTable } from "@/components/admin/agent/agent-runs-table";
import { requireSuperAdmin } from "@/server/admin/guard";
import { hasPasswordCredential } from "@/server/system/credentials";
import { requireRecentAuth } from "@/server/admin/recent-auth";
import { getAgentKillSwitch } from "@/server/admin/agent/kill-switch";
import {
  AGENT_LOGS_RANGE_LABELS,
  getAgentErrorBreakdown,
  getAgentGuardHits,
  getAgentLogsFilterOptions,
  getAgentLogsSummary,
  getAgentModelBreakdown,
  getAgentToolFailureRanking,
  getAgentUserBreakdown,
  normalizeAgentLogsRange,
  queryAgentRuns,
  type AgentLogsFilters,
  type AgentLogsRange,
} from "@/server/admin/agent/logs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agent logs" };

type SearchParams = {
  user?: string | string[];
  model?: string | string[];
  provider?: string | string[];
  status?: string | string[];
  errorCode?: string | string[];
  range?: string | string[];
  cursor?: string | string[];
};

const WHEN_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function first(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return WHEN_FORMAT.format(new Date(iso));
}

function formatLatency(value: number | null): string {
  if (value === null) return "—";
  return value < 1000 ? `${value} ms` : `${(value / 1000).toFixed(2)} s`;
}

function formatTokens(value: number): string {
  return value.toLocaleString("en-IN");
}

function logsHref(filters: {
  range: AgentLogsRange;
  user: string;
  model: string;
  provider: string;
  status: string;
  errorCode: string;
  cursor?: string | null;
}): string {
  const params = new URLSearchParams();
  if (filters.range !== "24h") params.set("range", filters.range);
  if (filters.user) params.set("user", filters.user);
  if (filters.model) params.set("model", filters.model);
  if (filters.provider) params.set("provider", filters.provider);
  if (filters.status) params.set("status", filters.status);
  if (filters.errorCode) params.set("errorCode", filters.errorCode);
  if (filters.cursor) params.set("cursor", filters.cursor);
  const qs = params.toString();
  return qs ? `/admin/agent-logs?${qs}` : "/admin/agent-logs";
}

function guardHitLabel(hit: string): string {
  if (hit === "plausibility_ask") return "Plausibility asks";
  if (hit === "money_cap") return "Money caps";
  return hit;
}

export default async function AdminAgentLogsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const admin = await requireSuperAdmin();
  const [raw, recentAuth] = await Promise.all([searchParams, requireRecentAuth(admin.id)]);
  const hasPassword = hasPasswordCredential(admin.id);
  const params = raw ?? {};

  const range = normalizeAgentLogsRange(first(params.range));
  const user = first(params.user).slice(0, 120);
  const model = first(params.model).slice(0, 120);
  const provider = first(params.provider).slice(0, 60);
  const status = first(params.status).slice(0, 30);
  const errorCode = first(params.errorCode).slice(0, 80);
  const cursor = first(params.cursor) || null;

  const now = new Date();
  const filters: AgentLogsFilters = {
    user,
    model,
    provider,
    status,
    errorCode,
    range,
  };
  const summary = getAgentLogsSummary(now);
  const filterOptions = getAgentLogsFilterOptions();
  const page = queryAgentRuns({ ...filters, cursor, limit: 50 }, now);
  const errorBreakdown = getAgentErrorBreakdown(filters, now);
  const modelBreakdown = getAgentModelBreakdown(filters, now);
  const userBreakdown = getAgentUserBreakdown(filters, now);
  const toolFailures = getAgentToolFailureRanking(filters, now);
  const guardHits = getAgentGuardHits(filters, now);
  const killSwitchEnabled = getAgentKillSwitch();
  const hasFilters = Boolean(user || model || provider || status || errorCode || range !== "24h");

  return (
    <Page width="dashboard">
      <PageHeader
        icon={Bot}
        title="Agent logs"
        description="Metadata from assistant runs across chat, API and MCP. Prompts, replies, tool arguments and tool results are never stored."
      />

      <Section
        title="Kill switch"
        description="One owner-controlled switch for every assistant entry point."
      >
        <AgentKillSwitch
          enabled={killSwitchEnabled}
          hasPassword={hasPassword}
          recentAuth={recentAuth}
        />
      </Section>

      <Section
        title="Last 24 hours"
        description="Run volume, errors, latency and proposal outcomes across all users."
      >
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[340px]:grid-cols-2 @min-[980px]:grid-cols-4">
          <div className="bg-bg p-4" data-testid="agent-stat-runs">
            <StatTile
              label="Runs · 24 h"
              value={summary.runs24h.toLocaleString("en-IN")}
              hint="Chat, API and MCP"
            />
          </div>
          <div className="bg-bg p-4" data-testid="agent-stat-error-rate">
            <StatTile
              label="Error rate · 24 h"
              value={`${Math.round(summary.errorRate * 100)}%`}
              hint={`${summary.errors24h} errors · ${summary.refused24h} refused`}
            />
          </div>
          <div className="bg-bg p-4" data-testid="agent-stat-latency">
            <StatTile
              label="Latency p50 / p95"
              value={`${formatLatency(summary.p50Latency)} / ${formatLatency(summary.p95Latency)}`}
              hint="Median and 95th percentile"
            />
          </div>
          <div className="bg-bg p-4" data-testid="agent-stat-capped">
            <StatTile
              label="Capped users · 24 h"
              value={summary.cappedUsers.toLocaleString("en-IN")}
              hint={`${summary.capped24h} capped runs`}
            />
          </div>
          <div className="bg-bg p-4" data-testid="agent-stat-auto-applied">
            <StatTile
              label="Auto-applied"
              value={summary.autoApplied.toLocaleString("en-IN")}
              hint="Latest snapshot per user"
            />
          </div>
          <div className="bg-bg p-4" data-testid="agent-stat-confirmed">
            <StatTile
              label="Confirmed"
              value={summary.confirmed.toLocaleString("en-IN")}
              hint="Applied after confirmation"
            />
          </div>
          <div className="bg-bg p-4" data-testid="agent-stat-rejected">
            <StatTile
              label="Rejected"
              value={summary.rejected.toLocaleString("en-IN")}
              hint="Proposals declined"
            />
          </div>
          <div className="bg-bg p-4" data-testid="agent-stat-undone">
            <StatTile
              label="Undone"
              value={summary.undone.toLocaleString("en-IN")}
              hint={`${summary.proposalsCreated} proposals created`}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Runs"
        description={`Newest first, 50 per page${page.rows.length > 0 ? ` · ${page.rows.length} shown` : ""}.`}
      >
        <form
          method="get"
          action="/admin/agent-logs"
          className="mb-4 grid gap-3 @min-[620px]:grid-cols-2 @min-[980px]:grid-cols-3"
        >
          <div className="min-w-0 space-y-1">
            <label htmlFor="agent-range" className="block text-[12px] font-medium text-text-muted">
              Range
            </label>
            <NativeSelect id="agent-range" name="range" defaultValue={range}>
              {(Object.keys(AGENT_LOGS_RANGE_LABELS) as AgentLogsRange[]).map((value) => (
                <option key={value} value={value}>
                  {AGENT_LOGS_RANGE_LABELS[value]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor="agent-user" className="block text-[12px] font-medium text-text-muted">
              User
            </label>
            <NativeSelect id="agent-user" name="user" defaultValue={user}>
              <option value="">All users</option>
              {filterOptions.users.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="agent-provider"
              className="block text-[12px] font-medium text-text-muted"
            >
              Provider
            </label>
            <NativeSelect id="agent-provider" name="provider" defaultValue={provider}>
              <option value="">All providers</option>
              {filterOptions.providers.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor="agent-model" className="block text-[12px] font-medium text-text-muted">
              Model
            </label>
            <NativeSelect id="agent-model" name="model" defaultValue={model}>
              <option value="">All models</option>
              <option value="__none__">No model</option>
              {filterOptions.models.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor="agent-status" className="block text-[12px] font-medium text-text-muted">
              Status
            </label>
            <NativeSelect id="agent-status" name="status" defaultValue={status}>
              <option value="">All statuses</option>
              {filterOptions.statuses.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="agent-error-code"
              className="block text-[12px] font-medium text-text-muted"
            >
              Error code
            </label>
            <NativeSelect id="agent-error-code" name="errorCode" defaultValue={errorCode}>
              <option value="">All error codes</option>
              {filterOptions.errorCodes.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex items-end gap-2 @min-[620px]:col-span-2 @min-[980px]:col-span-3">
            <Button type="submit" variant="outline" size="sm">
              Apply filters
            </Button>
            {hasFilters ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/agent-logs">Clear</Link>
              </Button>
            ) : null}
          </div>
        </form>

        <AgentRunsTable rows={page.rows} />

        {cursor || page.nextCursor ? (
          <div className="mt-4 flex items-center justify-between gap-3">
            {cursor ? (
              <Button asChild variant="ghost" size="sm">
                <Link href={logsHref({ range, user, model, provider, status, errorCode })}>
                  Newest
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {page.nextCursor ? (
              <Button asChild variant="outline" size="sm">
                <Link
                  rel="next"
                  href={logsHref({
                    range,
                    user,
                    model,
                    provider,
                    status,
                    errorCode,
                    cursor: page.nextCursor,
                  })}
                >
                  Next page
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </Section>

      <Section
        title="Error codes"
        description="Grouped failures for the current range and filters."
      >
        {errorBreakdown.length === 0 ? (
          <EmptyState title="No error codes in this range." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Error code
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Runs
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {errorBreakdown.map((row) => (
                  <tr key={row.errorCode} className="hover:bg-bg-subtle">
                    <td className="px-3 py-2 font-mono text-[12px] text-text">{row.errorCode}</td>
                    <td className="px-3 py-2 text-right text-[12px] tabular-nums text-text">
                      {row.count.toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="By model"
        description="Volume, errors, latency and tokens per provider model."
      >
        {modelBreakdown.length === 0 ? (
          <EmptyState title="No runs in this range." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Provider / model
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Runs
                  </th>
                  <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    Errors
                  </th>
                  <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    p50 / p95
                  </th>
                  <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    Tokens in / out
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {modelBreakdown.map((row) => (
                  <tr key={`${row.provider}:${row.model ?? ""}`} className="hover:bg-bg-subtle">
                    <td className="px-3 py-2 text-[12px] text-text">
                      <span className="block font-medium">{row.provider}</span>
                      <span className="block truncate text-[11px] text-text-muted">
                        {row.model ?? "—"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-[12px] tabular-nums text-text">
                      {row.runs.toLocaleString("en-IN")}
                    </td>
                    <td className="hidden px-3 py-2 text-right text-[12px] tabular-nums text-text sm:table-cell">
                      {row.errors}
                      {row.refused > 0 ? (
                        <span className="text-text-muted"> +{row.refused} refused</span>
                      ) : null}
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 text-right text-[12px] tabular-nums text-text sm:table-cell">
                      {formatLatency(row.p50Latency)} / {formatLatency(row.p95Latency)}
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 text-right text-[12px] tabular-nums text-text sm:table-cell">
                      {formatTokens(row.tokensIn)} / {formatTokens(row.tokensOut)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="By user"
        description="Calls today compared with each user's daily cap, from their latest run snapshot."
      >
        {userBreakdown.length === 0 ? (
          <EmptyState title="No users with agent runs yet." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    User
                  </th>
                  <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    Runs
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Calls today / cap
                  </th>
                  <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    Errors
                  </th>
                  <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    Last run
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {userBreakdown.map((row) => {
                  const capped = row.dailyCap !== null && (row.callsToday ?? 0) >= row.dailyCap;
                  return (
                    <tr key={row.userId} className="hover:bg-bg-subtle">
                      <td className="max-w-[150px] px-3 py-2 sm:max-w-[220px]">
                        <span className="block truncate text-[12px] text-text">
                          {row.userLabel}
                        </span>
                        {row.runsToday > 0 ? (
                          <span className="block text-[11px] text-text-muted">
                            {row.runsToday} run{row.runsToday === 1 ? "" : "s"} today
                          </span>
                        ) : null}
                      </td>
                      <td className="hidden px-3 py-2 text-right text-[12px] tabular-nums text-text sm:table-cell">
                        {row.runs.toLocaleString("en-IN")}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-[12px] tabular-nums text-text">
                        {row.callsToday ?? 0} / {row.dailyCap ?? "—"}
                        {capped ? (
                          <span className="ms-1.5 text-[11px] font-medium text-warning">
                            Capped
                          </span>
                        ) : null}
                      </td>
                      <td className="hidden px-3 py-2 text-right text-[12px] tabular-nums text-text sm:table-cell">
                        {row.errors}
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2 text-right text-[12px] tabular-nums text-text-muted sm:table-cell">
                        {formatWhen(row.lastRunAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="Tool failures"
        description="Tools that errored or were refused, ranked by failure count in the current range."
      >
        {toolFailures.length === 0 ? (
          <EmptyState title="No tool failures in this range." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Tool
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Failures
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Runs
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {toolFailures.map((row) => (
                  <tr key={row.tool} className="hover:bg-bg-subtle">
                    <td className="px-3 py-2 font-mono text-[12px] text-text">{row.tool}</td>
                    <td className="px-3 py-2 text-right text-[12px] tabular-nums text-text">
                      {row.failures.toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-2 text-right text-[12px] tabular-nums text-text-muted">
                      {row.runs.toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="Guard hits"
        description="Safety guards that asked a question or stopped a tool call."
      >
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border @min-[620px]:grid-cols-2">
          {guardHits.map((row) => (
            <div key={row.hit} className="bg-bg p-4" data-testid={`agent-guard-${row.hit}`}>
              <StatTile
                label={guardHitLabel(row.hit)}
                value={row.count.toLocaleString("en-IN")}
                hint={
                  row.hit === "money_cap"
                    ? "Large money amounts awaiting confirmation"
                    : row.hit === "plausibility_ask"
                      ? "Clarifying questions before acting"
                      : row.hit
                }
              />
            </div>
          ))}
        </div>
      </Section>
    </Page>
  );
}
