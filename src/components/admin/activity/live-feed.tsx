"use client";

import * as React from "react";
import { loadActivityFeedAction } from "@/server/admin/activity/load-feed";
import type { ActivityFeedPage, ActivityFeedRow } from "@/server/admin/activity/feed";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/lifeos/empty-state";
import { cn } from "@/lib/utils";

export type FeedUserOption = { id: string; maskedEmail: string };
export type FeedActionOption = { value: string; label: string };

const REFRESH_MS = 10_000;

function feedTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function withHhMmSs(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function ActivityLiveFeed({
  initial,
  userOptions,
  areaOptions,
  actions,
}: {
  initial: ActivityFeedPage;
  userOptions: FeedUserOption[];
  areaOptions: readonly string[];
  actions: FeedActionOption[];
}) {
  const [rows, setRows] = React.useState<ActivityFeedRow[]>(initial.rows);
  const [nextCursor, setNextCursor] = React.useState<string | null>(initial.nextCursor);
  const [userId, setUserId] = React.useState("");
  const [area, setArea] = React.useState("");
  const [action, setAction] = React.useState("");
  const [paused, setPaused] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = React.useState<string | null>(initial.generatedAt);
  const requestId = React.useRef(0);
  const mounted = React.useRef(false);

  const load = React.useCallback(
    async (options: { cursor?: string | null; append?: boolean; background?: boolean } = {}) => {
      const id = requestId.current + 1;
      requestId.current = id;
      if (options.append) setLoadingMore(true);
      else if (!options.background) setLoading(true);
      try {
        const page = await loadActivityFeedAction({
          userId: userId || null,
          area: area || null,
          action: action || null,
          cursor: options.cursor ?? null,
        });
        if (requestId.current !== id) return;
        setError(null);
        setUpdatedAt(page.generatedAt);
        if (options.append) {
          setRows((current) => {
            const seen = new Set(current.map((row) => row.id));
            return [...current, ...page.rows.filter((row) => !seen.has(row.id))];
          });
          setNextCursor(page.nextCursor);
        } else {
          setRows(page.rows);
          setNextCursor(page.nextCursor);
        }
      } catch {
        if (requestId.current !== id) return;
        if (!options.background) setError("Could not refresh the activity feed.");
      } finally {
        if (requestId.current === id) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [userId, area, action],
  );

  React.useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    void load();
  }, [load]);

  React.useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void load({ background: true });
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [paused, load]);

  function togglePaused() {
    if (paused) {
      setPaused(false);
      void load({ background: true });
    } else {
      setPaused(true);
    }
  }

  const hasFilters = Boolean(userId || area || action);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-[160px]">
          <label
            htmlFor="activity-filter-user"
            className="mb-1 block text-[12px] font-medium text-text-muted"
          >
            User
          </label>
          <select
            id="activity-filter-user"
            data-testid="activity-filter-user"
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
            className="h-11 w-full rounded-md border border-border bg-bg px-2.5 text-[13px] text-text md:h-9"
          >
            <option value="">All users</option>
            {userOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.maskedEmail}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 flex-1 basis-[140px]">
          <label
            htmlFor="activity-filter-area"
            className="mb-1 block text-[12px] font-medium text-text-muted"
          >
            Area
          </label>
          <select
            id="activity-filter-area"
            data-testid="activity-filter-area"
            value={area}
            onChange={(event) => setArea(event.target.value)}
            className="h-11 w-full rounded-md border border-border bg-bg px-2.5 text-[13px] text-text md:h-9"
          >
            <option value="">All areas</option>
            {areaOptions.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 flex-1 basis-[170px]">
          <label
            htmlFor="activity-filter-action"
            className="mb-1 block text-[12px] font-medium text-text-muted"
          >
            Action
          </label>
          <select
            id="activity-filter-action"
            data-testid="activity-filter-action"
            value={action}
            onChange={(event) => setAction(event.target.value)}
            className="h-11 w-full rounded-md border border-border bg-bg px-2.5 text-[13px] text-text md:h-9"
          >
            <option value="">All actions</option>
            {actions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="activity-pause"
            aria-pressed={paused}
            onClick={togglePaused}
          >
            {paused ? "Resume" : "Pause"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-text-muted">
        <p role="status" className="flex items-center gap-1.5">
          <span
            className={cn(
              "inline-block h-1.5 w-1.5 rounded-full",
              paused ? "bg-text-muted" : "bg-success",
            )}
            aria-hidden="true"
          />
          {paused
            ? "Paused — feed will not refresh."
            : "Live — refreshes every 10 seconds."}
        </p>
        <span className="tabular-nums">
          {updatedAt ? `Checked ${withHhMmSs(new Date(updatedAt))} IST` : "Checking…"}
        </span>
      </div>

      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      {loading && rows.length === 0 ? (
        <p className="text-[13px] text-text-muted">Loading activity…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            hasFilters
              ? "No activity matches these filters."
              : "No activity recorded yet."
          }
          description="Events appear here as people use the app. Only the area and action name are stored."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border" data-testid="activity-feed">
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li
                key={row.id}
                data-testid="activity-feed-row"
                data-action={row.action}
                data-area={row.area}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2.5 text-[13px]"
              >
                <p className="min-w-0 flex-1 basis-[220px] leading-snug">
                  <span className="text-text-muted">{row.role}</span>{" "}
                  <span className="font-medium text-text">{row.maskedEmail}</span>{" "}
                  <span className="text-text-muted">{row.phrase}</span>
                </p>
                <div className="flex shrink-0 items-center gap-2 text-[12px] text-text-muted">
                  <span className="rounded-sm bg-bg-muted px-1.5 py-0.5 text-[11px]">
                    {row.area}
                  </span>
                  <time dateTime={row.createdAt} className="tabular-nums">
                    {feedTime(row.createdAt)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {nextCursor ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="activity-load-more"
            disabled={loadingMore}
            onClick={() => void load({ cursor: nextCursor, append: true })}
          >
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
