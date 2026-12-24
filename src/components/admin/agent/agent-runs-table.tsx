"use client";

import * as React from "react";
import { Bot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { EmptyState } from "@/components/lifeos/empty-state";
import type { AgentRunListRow } from "@/server/admin/agent/logs";

const WHEN_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function whenLabel(iso: string): string {
  return WHEN_FORMAT.format(new Date(iso));
}

function statusClass(status: string): string {
  if (status === "ok") return "text-success";
  if (status === "capped") return "text-warning";
  if (status === "refused") return "text-text";
  return "text-danger";
}

function latencyLabel(value: number | null): string {
  if (value === null) return "—";
  if (value < 1000) return `${value} ms`;
  return `${(value / 1000).toFixed(2)} s`;
}

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-border py-2 text-[13px] last:border-b-0">
      <dt className="w-[136px] shrink-0 text-[12px] text-text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-text">{children}</dd>
    </div>
  );
}

function ListChips({ items }: { items: string[] }) {
  if (items.length === 0) return <span className="text-text-muted">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((item) => (
        <Badge key={item} className="font-mono text-[11px]">
          {item}
        </Badge>
      ))}
    </span>
  );
}

export function AgentRunsTable({ rows }: { rows: AgentRunListRow[] }) {
  const [selected, setSelected] = React.useState<AgentRunListRow | null>(null);

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-border px-4 py-6">
        <EmptyState
          icon={Bot}
          title="No agent runs match these filters."
          description="Try a wider range or clear a filter."
        />
      </div>
    );
  }

  return (
    <>
      <div className="hidden overflow-hidden rounded-lg border border-border md:block">
        <table className="w-full text-left text-[13px]" aria-label="Agent runs">
          <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                When
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                User
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Provider / model
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Status
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Latency
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Tools
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.id} data-testid="agent-run-row" className="align-top hover:bg-bg-subtle">
                <td className="whitespace-nowrap px-3 py-2.5 text-[12px] tabular-nums text-text-muted">
                  {whenLabel(row.createdAt)}
                </td>
                <td className="max-w-[130px] truncate px-3 py-2.5 text-[12px] text-text">
                  {row.userLabel}
                </td>
                <td className="px-3 py-2.5">
                  <span className="block text-[12px] text-text">{row.provider}</span>
                  <span className="block max-w-[130px] truncate text-[11px] text-text-muted">
                    {row.model ?? "—"}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span className={`block text-[12px] font-medium ${statusClass(row.status)}`}>
                    {row.status}
                  </span>
                  {row.errorCode ? (
                    <span className="block max-w-[110px] truncate font-mono text-[11px] text-text-muted">
                      {row.errorCode}
                    </span>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-[12px] tabular-nums text-text">
                  <span className="block">{latencyLabel(row.latencyMs)}</span>
                  {row.autoAppliedCount > 0 ? (
                    <span className="block text-[11px] text-text-muted">
                      auto {row.autoAppliedCount}
                    </span>
                  ) : null}
                </td>
                <td className="max-w-[120px] px-3 py-2.5">
                  <span className="block truncate text-[12px] text-text">
                    {row.toolNames.length > 0 ? row.toolNames.slice(0, 2).join(", ") : "—"}
                  </span>
                  {row.toolNames.length > 2 ? (
                    <span className="block text-[11px] text-text-muted">
                      +{row.toolNames.length - 2} more
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => setSelected(row)}
                    aria-label={`View run ${row.id}`}
                    className="min-h-8 rounded-md px-2 text-[12px] text-accent-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border md:hidden">
        {rows.map((row) => (
          <li key={row.id} data-testid="agent-run-row">
            <button
              type="button"
              onClick={() => setSelected(row)}
              className="flex min-h-11 w-full items-start justify-between gap-3 px-3 py-3 text-left transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
            >
              <span className="sr-only">View run: </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-text">
                  {row.provider}
                  {row.model ? ` · ${row.model}` : ""}
                </p>
                <p className="mt-0.5 truncate text-[12px] text-text-muted">
                  {row.userLabel} · {row.status}
                  {row.errorCode ? ` · ${row.errorCode}` : ""}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[12px] tabular-nums text-text">{latencyLabel(row.latencyMs)}</p>
                <p className="mt-0.5 text-[11px] tabular-nums text-text-muted">
                  {whenLabel(row.createdAt)}
                </p>
              </div>
            </button>
          </li>
        ))}
      </ul>

      <ResponsiveSheet
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Run details"
        description="Metadata only — no prompts, replies, arguments or tool results are stored."
      >
        {selected ? (
          <div data-testid="agent-run-detail">
            <dl className="border-t border-border">
              <MetaRow label="Run id">
                <span className="break-all font-mono text-[11px]">{selected.id}</span>
              </MetaRow>
              <MetaRow label="When">{whenLabel(selected.createdAt)}</MetaRow>
              <MetaRow label="User">{selected.userLabel}</MetaRow>
              <MetaRow label="Provider">{selected.provider}</MetaRow>
              <MetaRow label="Model">{selected.model ?? "—"}</MetaRow>
              <MetaRow label="Status">
                <span className={statusClass(selected.status)}>{selected.status}</span>
              </MetaRow>
              <MetaRow label="Error code">
                <span className="font-mono text-[12px]">{selected.errorCode ?? "—"}</span>
              </MetaRow>
              <MetaRow label="Latency">{latencyLabel(selected.latencyMs)}</MetaRow>
              <MetaRow label="Tokens">
                {selected.tokensIn.toLocaleString("en-IN")} in /{" "}
                {selected.tokensOut.toLocaleString("en-IN")} out
              </MetaRow>
              <MetaRow label="Tools called">
                <ListChips items={selected.toolNames} />
              </MetaRow>
              <MetaRow label="Tool failures">
                <ListChips items={selected.toolFailures} />
              </MetaRow>
              <MetaRow label="Guard hits">
                <ListChips items={selected.guardHits} />
              </MetaRow>
              <MetaRow label="Auto-applied">{selected.autoAppliedCount}</MetaRow>
              <MetaRow label="Proposals">
                {selected.proposalsCreated} created · {selected.proposalsConfirmed} confirmed ·{" "}
                {selected.proposalsRejected} rejected · {selected.proposalsUndone} undone
              </MetaRow>
              <MetaRow label="Usage snapshot">
                {selected.callsToday !== null || selected.dailyCap !== null
                  ? `${selected.callsToday ?? 0} calls today / cap ${selected.dailyCap ?? "—"}`
                  : "—"}
              </MetaRow>
            </dl>
          </div>
        ) : null}
      </ResponsiveSheet>
    </>
  );
}
