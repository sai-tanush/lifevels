import * as React from "react";
import { formatDate, formatDayMonth } from "@/lib/dates";
import { ChartEmpty, ChartFrame } from "@/components/charts/chart-frame";
import type {
  AreaCount,
  DailyCountPoint,
  RetentionCohort,
  SignInsPoint,
} from "@/server/admin/activity/analytics";

const numberFormat = new Intl.NumberFormat("en-IN");
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function DataTable({
  summary = "View data table",
  columns,
  rows,
}: {
  summary?: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}) {
  return (
    <details className="mt-2 text-[12px] text-text-muted">
      <summary className="cursor-pointer select-none py-1 hover:text-text">{summary}</summary>
      <div
        className="mt-1 overflow-x-auto rounded-md border border-border"
        tabIndex={0}
        role="region"
        aria-label={summary}
      >
        <table className="w-full min-w-[280px] border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-bg-subtle">
              {columns.map((column) => (
                <th key={column} scope="col" className="px-2.5 py-1.5 font-medium text-text-muted">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-b border-border last:border-b-0">
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={`px-2.5 py-1.5 ${cellIndex === 0 ? "text-text" : "tabular-nums"}`}
                  >
                    {typeof cell === "number" ? numberFormat.format(cell) : cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function AxisDates({ first, middle, last }: { first: string; middle: string; last: string }) {
  return (
    <div
      className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-text-muted"
      aria-hidden="true"
    >
      <span>{formatDayMonth(first)}</span>
      <span>{formatDayMonth(middle)}</span>
      <span>{formatDayMonth(last)}</span>
    </div>
  );
}

export function SignupsChart({ data }: { data: DailyCountPoint[] }) {
  const total = data.reduce((sum, point) => sum + point.count, 0);
  const peak = data.reduce(
    (best, point) => (point.count > best.count ? point : best),
    data[0] ?? { date: "", count: 0 },
  );
  const max = Math.max(1, ...data.map((point) => point.count));
  const first = data[0]?.date ?? "";
  const middle = data[Math.floor(data.length / 2)]?.date ?? first;
  const last = data[data.length - 1]?.date ?? first;
  return (
    <ChartFrame
      title="Signups · last 30 days"
      takeaway={
        total > 0
          ? `${numberFormat.format(total)} new ${total === 1 ? "account" : "accounts"} · peak ${formatDayMonth(peak.date)} (${peak.count})`
          : "No signups in the last 30 days."
      }
    >
      <div
        role="img"
        aria-label={`Signups per IST day for the last 30 days. ${total} total, peak ${peak.count} on ${formatDate(peak.date)}.`}
        className="relative"
      >
        <div className="relative flex h-[110px] items-end gap-[2px] border-b border-chart-grid">
          <div
            className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-chart-grid"
            aria-hidden="true"
          />
          {data.map((point) => {
            const height = point.count > 0 ? Math.max(4, (point.count / max) * 100) : 0;
            return (
              <div key={point.date} className="flex h-full min-w-0 flex-1 items-end">
                <span
                  className="block w-full rounded-t-[2px] bg-accent"
                  style={{ height: `${height}%` }}
                  title={`${formatDate(point.date)}: ${point.count} signup${point.count === 1 ? "" : "s"}`}
                />
              </div>
            );
          })}
        </div>
        <AxisDates first={first} middle={middle} last={last} />
      </div>
      <DataTable
        columns={["Date (IST)", "Signups"]}
        rows={data.map((point) => [formatDate(point.date), point.count])}
      />
    </ChartFrame>
  );
}

export function VerifiedSplitChart({
  split,
}: {
  split: { verified: number; unverified: number; total: number };
}) {
  if (split.total === 0) {
    return (
      <ChartFrame title="Verified accounts" takeaway="No accounts yet.">
        <ChartEmpty message="Verified vs unverified appears once accounts exist." />
      </ChartFrame>
    );
  }
  const verifiedPct = Math.round((split.verified / split.total) * 100);
  const unverifiedPct = 100 - verifiedPct;
  return (
    <ChartFrame
      title="Verified accounts"
      takeaway={`${verifiedPct}% of ${numberFormat.format(split.total)} accounts confirmed their email.`}
    >
      <div
        role="img"
        aria-label={`${split.verified} verified accounts and ${split.unverified} unverified accounts.`}
        className="flex h-2.5 overflow-hidden rounded-full bg-bg-muted"
      >
        {split.verified > 0 ? (
          <span className="block h-full bg-success" style={{ width: `${verifiedPct}%` }} />
        ) : null}
        {split.unverified > 0 ? (
          <span className="block h-full bg-area-gray" style={{ width: `${unverifiedPct}%` }} />
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          Verified{" "}
          <span className="tabular-nums text-text">{numberFormat.format(split.verified)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-area-gray" aria-hidden="true" />
          Unverified{" "}
          <span className="tabular-nums text-text">{numberFormat.format(split.unverified)}</span>
        </span>
      </div>
    </ChartFrame>
  );
}

export function SignInsChart({ data }: { data: SignInsPoint[] }) {
  const success = data.reduce((sum, point) => sum + point.success, 0);
  const failed = data.reduce((sum, point) => sum + point.failed, 0);
  const max = Math.max(1, ...data.map((point) => point.success + point.failed));
  const first = data[0]?.date ?? "";
  const middle = data[Math.floor(data.length / 2)]?.date ?? first;
  const last = data[data.length - 1]?.date ?? first;
  return (
    <ChartFrame
      title="Sign-ins · last 14 days"
      takeaway={`${numberFormat.format(success)} successful, ${numberFormat.format(failed)} failed`}
    >
      <div
        role="img"
        aria-label={`Sign-in attempts per IST day for the last 14 days: ${success} successful and ${failed} failed.`}
      >
        <div className="flex h-[100px] items-end gap-[4px] border-b border-chart-grid">
          {data.map((point) => {
            const failedHeight = point.failed > 0 ? (point.failed / max) * 100 : 0;
            const successHeight = point.success > 0 ? (point.success / max) * 100 : 0;
            return (
              <div
                key={point.date}
                className="flex h-full min-w-0 flex-1 flex-col justify-end gap-[1px]"
                title={`${formatDate(point.date)}: ${point.success} successful, ${point.failed} failed`}
              >
                {failedHeight > 0 ? (
                  <span
                    className="block w-full rounded-t-[2px] bg-danger"
                    style={{ height: `${failedHeight}%` }}
                  />
                ) : null}
                {successHeight > 0 ? (
                  <span
                    className={`block w-full bg-accent ${failedHeight > 0 ? "" : "rounded-t-[2px]"}`}
                    style={{ height: `${successHeight}%` }}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
        <AxisDates first={first} middle={middle} last={last} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" /> Successful
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" /> Failed
        </span>
      </div>
      <DataTable
        columns={["Date (IST)", "Successful", "Failed"]}
        rows={data.map((point) => [formatDate(point.date), point.success, point.failed])}
      />
    </ChartFrame>
  );
}

export function TopAreasChart({ data }: { data: AreaCount[] }) {
  const total = data.reduce((sum, row) => sum + row.count, 0);
  return (
    <ChartFrame
      title="Top areas this week"
      takeaway={
        total > 0
          ? `${numberFormat.format(total)} recorded actions since Monday`
          : "No recorded actions this week yet."
      }
    >
      {data.length === 0 ? (
        <ChartEmpty message="Actions appear after members use the app." />
      ) : (
        <ul className="space-y-2.5" data-testid="admin-top-areas">
          {data.map((row) => {
            const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
            const width = Math.max(2, Math.round((row.count / (data[0]?.count || 1)) * 100));
            return (
              <li
                key={row.area}
                className="grid grid-cols-[92px_minmax(0,1fr)_64px] items-center gap-3 text-[13px]"
              >
                <span className="truncate text-text">{row.area}</span>
                <span className="h-2 overflow-hidden rounded-full bg-bg-muted" aria-hidden="true">
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${width}%` }}
                  />
                </span>
                <span className="text-right text-[12px] tabular-nums text-text-muted">
                  {numberFormat.format(row.count)} · {pct}%
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </ChartFrame>
  );
}

export function RetentionStrip({ cohorts, weeks }: { cohorts: RetentionCohort[]; weeks: number }) {
  const weekLabels = Array.from({ length: weeks }, (_, index) => `Week ${index}`);
  return (
    <ChartFrame
      title="Retention by signup week"
      takeaway="Share of each signup cohort with any recorded action in week N after signup."
    >
      <div
        className="overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Retention by signup week (scrollable)"
      >
        <table
          className="w-full min-w-[420px] border-separate border-spacing-[3px] text-[12px]"
          data-testid="admin-retention-strip"
        >
          <caption className="sr-only">
            Retention cohorts: active members in each week after their signup week (IST).
          </caption>
          <thead>
            <tr>
              <th scope="col" className="px-1 text-left font-medium text-text-muted">
                Signup week
              </th>
              {weekLabels.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="px-1 text-center font-medium text-text-muted"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map((cohort) => (
              <tr key={cohort.cohortStart}>
                <th scope="row" className="whitespace-nowrap px-1 text-left font-normal text-text">
                  <span className="block">{formatDayMonth(cohort.cohortStart)}</span>
                  <span className="block text-[11px] text-text-muted">
                    {cohort.size} {cohort.size === 1 ? "user" : "users"}
                  </span>
                </th>
                {cohort.cells.map((cell) => {
                  const tint = cell.pct === null ? 0 : Math.max(4, Math.round(cell.pct * 0.24));
                  return (
                    <td key={cell.week} className="p-0">
                      <div
                        className="flex h-10 items-center justify-center rounded-[4px] text-[12px] tabular-nums text-text"
                        style={{
                          backgroundColor:
                            cell.pct === null
                              ? "transparent"
                              : `color-mix(in srgb, var(--accent) ${tint}%, var(--bg-muted))`,
                        }}
                        title={
                          cell.pct === null
                            ? "Not reached yet"
                            : `${cell.active} of ${cell.eligible} active (${cell.pct}%)`
                        }
                      >
                        {cell.pct === null ? (
                          <span className="text-text-muted">—</span>
                        ) : (
                          `${cell.pct}%`
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartFrame>
  );
}

export function DeviceSplitChart({
  split,
}: {
  split: { desktop: number; mobile: number; total: number };
}) {
  if (split.total === 0) {
    return (
      <ChartFrame title="Device split" takeaway="Last device per user (presence).">
        <ChartEmpty message="Device split appears once people sign in." />
      </ChartFrame>
    );
  }
  const desktopPct = Math.round((split.desktop / split.total) * 100);
  const mobilePct = 100 - desktopPct;
  return (
    <ChartFrame
      title="Device split"
      takeaway={`${numberFormat.format(split.total)} users with a recorded device · last seen device.`}
    >
      <div
        role="img"
        aria-label={`${split.desktop} desktop users and ${split.mobile} mobile users.`}
        className="flex h-2.5 overflow-hidden rounded-full bg-bg-muted"
      >
        {split.desktop > 0 ? (
          <span className="block h-full bg-accent" style={{ width: `${desktopPct}%` }} />
        ) : null}
        {split.mobile > 0 ? (
          <span className="block h-full bg-area-blue" style={{ width: `${mobilePct}%` }} />
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          Desktop <span className="tabular-nums text-text">{split.desktop}</span> ({desktopPct}%)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-area-blue" aria-hidden="true" />
          Mobile <span className="tabular-nums text-text">{split.mobile}</span> ({mobilePct}%)
        </span>
      </div>
    </ChartFrame>
  );
}

function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function PeakHoursChart({
  grid,
  max,
  total,
}: {
  grid: number[][];
  max: number;
  total: number;
}) {
  if (total === 0 || max === 0) {
    return (
      <ChartFrame
        title="Peak hours (IST)"
        takeaway="Actions by weekday and hour over the last 28 days."
      >
        <ChartEmpty message="No activity in the last 28 days yet." />
      </ChartFrame>
    );
  }
  let peak = { weekday: 0, hour: 0, value: 0 };
  for (let day = 0; day < 7; day += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      if (grid[day][hour] > peak.value) peak = { weekday: day, hour, value: grid[day][hour] };
    }
  }
  return (
    <ChartFrame
      title="Peak hours (IST)"
      takeaway={`${numberFormat.format(total)} recorded actions in the last 28 days · busiest ${WEEKDAYS[peak.weekday]} ${hourLabel(peak.hour)} (${peak.value})`}
    >
      <div
        className="overflow-x-auto pb-1"
        tabIndex={0}
        role="region"
        aria-label="Peak hours heatmap (scrollable)"
      >
        <div
          role="img"
          aria-label={`Activity heatmap by IST weekday and hour for the last 28 days. ${total} total actions, peak ${peak.value} on ${WEEKDAYS[peak.weekday]} at ${hourLabel(peak.hour)}.`}
          className="min-w-[520px]"
        >
          <div className="grid grid-cols-[30px_repeat(24,minmax(0,1fr))] items-center gap-[2px]">
            <span aria-hidden="true" />
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                key={`hour-${hour}`}
                className="text-center text-[10px] tabular-nums text-text-muted"
                aria-hidden="true"
              >
                {hour % 3 === 0 ? hour : ""}
              </span>
            ))}
            {grid.map((row, day) => (
              <React.Fragment key={WEEKDAYS[day]}>
                <span className="text-[11px] text-text-muted" aria-hidden="true">
                  {WEEKDAYS[day]}
                </span>
                {row.map((value, hour) => {
                  const ratio = max > 0 ? value / max : 0;
                  const tint =
                    value <= 0
                      ? "var(--bg-muted)"
                      : ratio <= 0.25
                        ? "color-mix(in srgb, var(--accent) 28%, var(--bg-muted))"
                        : ratio <= 0.5
                          ? "color-mix(in srgb, var(--accent) 48%, var(--bg-muted))"
                          : ratio <= 0.75
                            ? "color-mix(in srgb, var(--accent) 70%, var(--bg-muted))"
                            : "var(--accent)";
                  return (
                    <span
                      key={`${day}-${hour}`}
                      className="block h-4 rounded-[2px]"
                      style={{ backgroundColor: tint }}
                      title={`${WEEKDAYS[day]} ${hourLabel(hour)} · ${value} ${value === 1 ? "action" : "actions"}`}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
      <DataTable
        summary="View hourly data table"
        columns={["Day", ...Array.from({ length: 24 }, (_, hour) => String(hour))]}
        rows={grid.map((row, day) => [WEEKDAYS[day], ...row])}
      />
    </ChartFrame>
  );
}
