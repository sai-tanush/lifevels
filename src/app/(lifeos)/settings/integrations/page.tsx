import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowLeft, Check, Plug, RefreshCw } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { getGoogleConnectionStatus } from "@/server/integrations/google";
import {
  disconnectGoogleAction,
  refreshCalendarsAction,
  saveCalendarsAction,
  syncGoogleAction,
} from "./actions";

export const metadata: Metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ERROR_MESSAGES: Record<string, string> = {
  not_configured:
    "Google OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env and restart the app.",
  denied: "Connection was cancelled in Google.",
  state: "The sign-in session expired. Try connecting again.",
  missing_code: "Google did not return a code. Try connecting again.",
  oauth: "Google refused the connection. Try again.",
  exchange_failed: "Could not finish connecting Google Calendar. Try again.",
  no_calendars: "Select at least one calendar to sync.",
  sync: "Calendar sync failed. Check the error below and try again.",
  not_connected: "Connect Google Calendar first.",
  refresh: "Could not load the calendar list. Try again.",
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function formatSyncTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default async function IntegrationsSettingsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const status = await getGoogleConnectionStatus();
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "localhost:3000";
  const proto =
    headerList.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const redirectUri =
    status.redirectUri ?? `${proto}://${host}/api/integrations/google/callback`;

  const errorKey = firstParam(params.error);
  const success = firstParam(params.success);
  const connectedJustNow = firstParam(params.connected) === "1";
  const syncedCount = firstParam(params.count);

  const errorMessage = errorKey ? ERROR_MESSAGES[errorKey] ?? "Something went wrong." : null;
  const successMessage = connectedJustNow
    ? "Google Calendar connected. Events for the next 30 days are synced."
    : success === "synced"
      ? `Calendar synced${syncedCount ? ` (${syncedCount} event${syncedCount === "1" ? "" : "s"})` : ""}.`
      : success === "calendars"
        ? "Calendars saved and synced."
        : success === "calendars_refreshed"
          ? "Calendar list refreshed."
          : success === "disconnected"
            ? "Google Calendar disconnected and cached events cleared."
            : null;

  return (
    <Page>
      <PageHeader
        icon={Plug}
        title="Integrations"
        description="Connect Google Calendar so today's events appear in the planner and planned blocks can be pushed out."
        actions={
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Settings
          </Link>
        }
      />

      {successMessage ? (
        <p
          role="status"
          className="mb-6 rounded-md border border-border bg-bg-subtle px-3 py-2 text-[13px] text-success"
        >
          {successMessage}
        </p>
      ) : null}
      {errorMessage ? (
        <p
          role="alert"
          className="mb-6 rounded-md border border-border bg-bg-subtle px-3 py-2 text-[13px] text-danger"
        >
          {errorMessage}
        </p>
      ) : null}

      <Section
        title="Google Calendar"
        description="Reads the next 30 days of events every 15 minutes and keeps them cached locally."
      >
        <div className="max-w-[680px] space-y-5">
          <dl className="space-y-1.5 text-[13px]">
            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
              <dt className="w-[136px] shrink-0 text-text-muted">Status</dt>
              <dd className="text-text">
                {!status.configured
                  ? "Not configured"
                  : status.connected
                    ? "Connected"
                    : "Not connected"}
              </dd>
            </div>
            {status.connected ? (
              <>
                {status.accountEmail ? (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    <dt className="w-[136px] shrink-0 text-text-muted">Account</dt>
                    <dd className="min-w-0 break-all text-text">{status.accountEmail}</dd>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                  <dt className="w-[136px] shrink-0 text-text-muted">Last sync</dt>
                  <dd className="text-text tabular-nums">
                    {status.lastSyncAt ? formatSyncTime(status.lastSyncAt) : "Not synced yet"}
                  </dd>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                  <dt className="w-[136px] shrink-0 text-text-muted">Calendars</dt>
                  <dd className="text-text">
                    {status.selectedCalendarIds.length} selected
                    {status.availableCalendars.length > 0
                      ? ` of ${status.availableCalendars.length}`
                      : ""}
                  </dd>
                </div>
                {status.lastSyncError ? (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    <dt className="w-[136px] shrink-0 text-text-muted">Last error</dt>
                    <dd className="min-w-0 break-words text-danger">{status.lastSyncError}</dd>
                  </div>
                ) : null}
              </>
            ) : null}
            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
              <dt className="w-[136px] shrink-0 text-text-muted">Redirect URI</dt>
              <dd className="min-w-0 break-all font-mono text-[12px] text-text-muted">
                {redirectUri}
              </dd>
            </div>
          </dl>

          {!status.configured ? (
            <div className="space-y-2 text-[13px] leading-relaxed text-text-muted">
              <p>
                Create an OAuth client in Google Cloud, then set{" "}
                <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
                  GOOGLE_CLIENT_ID
                </code>
                ,{" "}
                <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
                  GOOGLE_CLIENT_SECRET
                </code>{" "}
                and{" "}
                <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
                  GOOGLE_REDIRECT_URI
                </code>{" "}
                in <code className="font-mono text-[12px] text-text">.env</code>.
              </p>
              <p className="text-[12px]">
                Step-by-step instructions are in the README under &ldquo;Google Calendar
                integration&rdquo;. Add the redirect URI above to the OAuth client.
              </p>
            </div>
          ) : !status.connected ? (
            <div className="space-y-3">
              <p className="text-[13px] text-text-muted">
                Connect your Google account to sync events and push planned gym or study blocks.
                Tokens are encrypted at rest with your SESSION_SECRET.
              </p>
              <Button asChild size="sm">
                <a href="/api/integrations/google/connect">Connect Google Calendar</a>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <form action={syncGoogleAction}>
                  <Button type="submit" variant="outline" size="sm">
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Sync now
                  </Button>
                </form>
                <form action={refreshCalendarsAction}>
                  <Button type="submit" variant="outline" size="sm">
                    Refresh calendar list
                  </Button>
                </form>
                <form action={disconnectGoogleAction} className="ml-auto">
                  <Button
                    type="submit"
                    variant="outline"
                    size="sm"
                    className="text-danger hover:bg-bg-subtle"
                  >
                    Disconnect
                  </Button>
                </form>
              </div>

              <div>
                <h3 className="mb-1 text-[13px] font-semibold text-text">Calendars to sync</h3>
                <p className="mb-3 text-[12px] text-text-muted">
                  Pick which calendars feed the planner. Changes trigger a fresh sync.
                </p>
                {status.availableCalendars.length === 0 ? (
                  <p className="text-[13px] text-text-muted">
                    No calendars loaded yet. Use &ldquo;Refresh calendar list&rdquo; above.
                  </p>
                ) : (
                  <form action={saveCalendarsAction} className="space-y-3">
                    <ul className="divide-y divide-border border-y border-border">
                      {status.availableCalendars.map((calendar) => {
                        const checked = status.selectedCalendarIds.includes(calendar.id);
                        return (
                          <li key={calendar.id}>
                            <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-[13px] text-text">
                              <input
                                type="checkbox"
                                name="calendarId"
                                value={calendar.id}
                                defaultChecked={checked}
                                className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                              />
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full bg-bg-muted"
                                style={calendar.color ? { backgroundColor: calendar.color } : undefined}
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 truncate">{calendar.summary}</span>
                              {calendar.primary ? (
                                <span className="shrink-0 text-[11px] text-text-muted">Primary</span>
                              ) : null}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="flex items-center gap-3">
                      <Button type="submit" size="sm">
                        <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Save calendars
                      </Button>
                      <span className="text-[12px] text-text-muted">
                        Syncs the next 30 days into the local cache.
                      </span>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </Section>
    </Page>
  );
}
