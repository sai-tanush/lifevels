import type { Metadata } from "next";
import { headers } from "next/headers";
import { Check, RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { RedirectUriBlock } from "@/components/lifeos/redirect-uri";
import { SetupDetails } from "@/components/lifeos/setup-details";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { getGoogleConnectionStatus } from "@/server/integrations/google";
import { getGmailAccess, getGmailConnectionStatus } from "@/server/integrations/gmail";
import {
  getStravaConnectionStatus,
  resolveStravaRedirectUri,
} from "@/server/integrations/strava";
import { getCurrentUser } from "@/server/system/current-user";
import {
  disconnectGoogleAction,
  refreshCalendarsAction,
  saveCalendarsAction,
  syncGoogleAction,
} from "./actions";
import { GmailSection } from "./gmail-section";
import { StravaSection } from "./strava-section";
import { SettingsFrame } from "../settings-frame";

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
  strava_not_configured:
    "Strava is not set up. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to .env and restart the app.",
  strava_denied: "Connection was cancelled in Strava.",
  strava_state: "The Strava sign-in session expired. Try connecting again.",
  strava_missing_code: "Strava did not return a code. Try connecting again.",
  strava_oauth: "Strava refused the connection. Try again.",
  strava_exchange_failed: "Could not finish connecting Strava. Try again.",
  strava_sync: "Strava sync failed. Check the error below and try again.",
  strava_merge: "Could not merge that duplicate. It may already be gone.",
  gmail_not_configured:
    "Gmail alerts are not set up. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env and restart the app.",
  gmail_denied: "Connection was cancelled in Google.",
  gmail_state: "The Gmail connection session expired. Try connecting again.",
  gmail_missing_code: "Google did not return a code. Try connecting again.",
  gmail_oauth: "Google refused the Gmail connection. Try again.",
  gmail_exchange_failed: "Could not finish connecting Gmail. Try again.",
  gmail_sync: "Gmail check failed. Check the error below and try again.",
  gmail_reconnect: "Gmail access was revoked. Reconnect Gmail to keep checking alerts.",
  gmail_senders_empty: "Add at least one valid sender email address.",
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function EnvCode({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
      {children}
    </code>
  );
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
  const user = await getCurrentUser();
  const isOwner = user?.role === "owner";
  const gmailAccess = await getGmailAccess();
  const [status, stravaStatus, gmailStatus] = await Promise.all([
    getGoogleConnectionStatus(),
    getStravaConnectionStatus(),
    gmailAccess.allowed ? getGmailConnectionStatus() : Promise.resolve(null),
  ]);
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "localhost:4120";
  const proto =
    headerList.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const origin = `${proto}://${host}`;
  const redirectUri =
    status.redirectUri ?? `${origin}/api/integrations/google/callback`;
  const stravaRedirectUri = resolveStravaRedirectUri(origin);

  const errorKey = firstParam(params.error);
  const success = firstParam(params.success);
  const connectedJustNow = firstParam(params.connected) === "1";
  const syncedCount = firstParam(params.count);
  const stravaImported = firstParam(params.imported);
  const stravaUpdated = firstParam(params.updated);
  const stravaRemoved = firstParam(params.removed);
  const gmailAdded = firstParam(params.added);
  const gmailUnreadable = firstParam(params.unreadable);
  const gmailAccepted = firstParam(params.accepted);

  const rawErrorMessage = errorKey ? ERROR_MESSAGES[errorKey] ?? "Something went wrong." : null;
  const errorMessage =
    rawErrorMessage && !isOwner && /(\.env|GOOGLE_|STRAVA_|GMAIL_)/.test(rawErrorMessage)
      ? "Not available on this server."
      : rawErrorMessage;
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
            : success === "strava_connected"
              ? "Strava connected and recent activities imported."
              : success === "strava_synced"
                ? `Strava synced (${stravaImported ?? "0"} new, ${stravaUpdated ?? "0"} updated).`
                : success === "strava_disconnected"
                  ? stravaRemoved
                    ? `Strava disconnected and ${stravaRemoved} imported activit${stravaRemoved === "1" ? "y" : "ies"} removed.`
                    : "Strava disconnected. Imported workouts were kept."
                  : success === "strava_merged"
                    ? "Duplicate merged. Kept your manual workout."
                    : success === "gmail_connected"
                      ? "Gmail connected. Recent bank alerts are in Finance → Alerts to review."
                      : success === "gmail_synced"
                        ? `Gmail checked: ${gmailAdded ?? "0"} alert${gmailAdded === "1" ? "" : "s"} added${gmailUnreadable && gmailUnreadable !== "0" ? `, ${gmailUnreadable} couldn't be read` : ""}${gmailAccepted && gmailAccepted !== "0" ? `, ${gmailAccepted} auto-accepted` : ""}.`
                        : success === "gmail_disconnected"
                          ? "Gmail disconnected and tokens removed."
                          : success === "gmail_senders_saved"
                            ? "Alert senders saved."
                            : success === "gmail_auto_saved"
                              ? "Auto-accept settings saved."
                              : null;

  return (
    <SettingsFrame
      active="integrations"
      title="Integrations"
      description={
        gmailAccess.allowed
          ? "Connect Google Calendar, Strava and Gmail bank alerts."
          : "Connect Google Calendar and Strava."
      }
    >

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

      <div className="divide-y divide-border">
      <div className="pb-8 md:pb-12">
      <Section
        title="Google Calendar"
        description="Next 30 days, synced every 15 minutes."
        className="pb-0 md:pb-0"
      >
        <div className="max-w-[680px] space-y-5">
          {!isOwner && !status.configured ? (
            <p className="text-[13px] text-text-muted">Not available on this server.</p>
          ) : (
            <>
              <dl className="space-y-1.5 text-[13px]">
                <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                  <dt className="w-[136px] shrink-0 text-text-muted">Status</dt>
                  <dd className="text-text">
                    {!status.configured
                      ? "Not set up"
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
                        <dd
                          className="min-w-0 break-all text-text"
                          title={status.accountEmail}
                        >
                          {status.accountEmail}
                        </dd>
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
                        <dd className="min-w-0 break-words text-danger">
                          {status.lastSyncError}
                        </dd>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </dl>

              {isOwner ? (
                <SetupDetails>
                  <p>
                    Create an OAuth client in Google Cloud, then set{" "}
                    <EnvCode>GOOGLE_CLIENT_ID</EnvCode>,{" "}
                    <EnvCode>GOOGLE_CLIENT_SECRET</EnvCode> and{" "}
                    <EnvCode>GOOGLE_REDIRECT_URI</EnvCode> in <EnvCode>.env</EnvCode>.
                  </p>
                  <p className="text-[12px]">
                    Step-by-step instructions are in the README under &ldquo;Google Calendar
                    integration&rdquo;. Add the redirect URI below to the OAuth client.
                  </p>
                  <RedirectUriBlock value={redirectUri} />
                </SetupDetails>
              ) : null}

              {!status.configured ? null : !status.connected ? (
                <div className="space-y-3">
                  <p className="text-[13px] text-text-muted">
                    Connect your Google account to sync events and push planned gym or study
                    blocks. Tokens are encrypted at rest with your SESSION_SECRET.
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
                        <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
                    <h3 className="mb-1 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
                      Calendars to sync
                    </h3>
                    <p className="mb-3 text-[13px] text-text-muted">
                      Pick which calendars feed the planner. Changes trigger a fresh sync.
                    </p>
                    {status.availableCalendars.length === 0 ? (
                      <EmptyState title="No calendars loaded yet. Use “Refresh calendar list” above." />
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
                            <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
            </>
          )}
        </div>
      </Section>
      </div>

      <div className="pb-8 md:pb-12">
        <StravaSection
          status={stravaStatus}
          redirectUri={stravaRedirectUri}
          isOwner={isOwner}
        />
      </div>

      {(gmailAccess.allowed && gmailStatus) || (!isOwner && gmailAccess.enabled) ? (
        <div>
          <GmailSection
            status={gmailAccess.allowed ? gmailStatus : null}
            redirectUri={gmailStatus?.redirectUri ?? `${origin}/api/integrations/gmail/callback`}
            isOwner={isOwner}
          />
        </div>
      ) : null}
      </div>
    </SettingsFrame>
  );
}
