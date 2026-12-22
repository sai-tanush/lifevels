import { RefreshCw } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { SetupDetails } from "@/components/lifeos/setup-details";
import { RedirectUriBlock } from "@/components/lifeos/redirect-uri";
import { Button } from "@/components/ui/button";
import type { StravaConnectionStatus } from "@/server/integrations/strava";
import {
  disconnectStravaAction,
  mergeStravaDuplicateAction,
  syncStravaAction,
} from "./actions";

function formatSyncTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatActivityTime(iso: string): string {
  return formatSyncTime(iso);
}

function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
}

function EnvCode({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
      {children}
    </code>
  );
}

export function StravaSection({
  status,
  redirectUri,
  isOwner,
}: {
  status: StravaConnectionStatus;
  redirectUri: string;
  isOwner: boolean;
}) {
  const unavailable = !isOwner && !status.configured;
  return (
    <Section
      title="Strava"
      description="Runs, rides, watches and racket sports from Strava, synced every 30 minutes."
    >
      <div className="max-w-[680px] space-y-5">
        {unavailable ? (
          <p className="text-[13px] text-text-muted">Not available on this server.</p>
        ) : (
          <>
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                <dt className="w-[136px] shrink-0 text-text-muted">Status</dt>
                <dd className="min-w-0 break-all text-text">
                  {!status.configured
                    ? "Not set up"
                    : status.connected
                      ? `Connected as ${status.athleteName ?? "Strava athlete"}`
                      : "Not connected"}
                </dd>
              </div>
              {status.connected ? (
                <>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    <dt className="w-[136px] shrink-0 text-text-muted">Last sync</dt>
                    <dd className="text-text tabular-nums">
                      {status.lastSyncAt ? formatSyncTime(status.lastSyncAt) : "Not synced yet"}
                    </dd>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    <dt className="w-[136px] shrink-0 text-text-muted">Imported</dt>
                    <dd className="text-text tabular-nums">
                      {status.importedCount} {status.importedCount === 1 ? "activity" : "activities"}
                    </dd>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    <dt className="w-[136px] shrink-0 text-text-muted">Webhooks</dt>
                    <dd className="text-text">
                      {status.webhookConfigured ? "On" : "Off — using the 30-minute sync"}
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
            </dl>

            {isOwner ? (
              <SetupDetails>
                <p>
                  Create a Strava API app, then set <EnvCode>STRAVA_CLIENT_ID</EnvCode>,{" "}
                  <EnvCode>STRAVA_CLIENT_SECRET</EnvCode> and{" "}
                  <EnvCode>STRAVA_WEBHOOK_VERIFY_TOKEN</EnvCode> in{" "}
                  <EnvCode>.env</EnvCode>.
                </p>
                <p className="text-[12px]">
                  Step-by-step instructions are in the README under &ldquo;Strava
                  integration&rdquo;. Use the redirect URI below as the authorization callback
                  domain path.
                </p>
                <RedirectUriBlock value={redirectUri} />
              </SetupDetails>
            ) : null}

            {!status.configured ? null : !status.connected ? (
              <div className="space-y-3">
                <p className="text-[13px] text-text-muted">
                  Connect Strava to import activities into Gym and Hobbies. Tokens are encrypted at
                  rest with your SESSION_SECRET.
                </p>
                <Button asChild size="sm">
                  <a href="/api/integrations/strava/connect">Connect Strava</a>
                </Button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  <form action={syncStravaAction}>
                    <Button type="submit" variant="outline" size="sm">
                      <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      Sync now
                    </Button>
                  </form>
                  <form
                    action={disconnectStravaAction}
                    className="flex flex-wrap items-center gap-3 sm:ml-auto"
                  >
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-text-muted lg:min-h-9">
                      <input
                        type="checkbox"
                        name="keepImported"
                        defaultChecked
                        className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                      />
                      Keep imported workouts
                    </label>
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

                {status.duplicates.length > 0 ? (
                  <div>
                    <h3 className="mb-1 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
                      Possible duplicates
                    </h3>
                    <p className="mb-3 text-[13px] text-text-muted">
                      These Strava imports overlap a workout you logged by hand. Merge keeps the
                      manual one and removes the imported copy.
                    </p>
                    <ul className="divide-y divide-border border-y border-border">
                      {status.duplicates.map((duplicate) => (
                        <li
                          key={duplicate.externalActivityId}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-[13px] font-medium text-text">
                              {duplicate.importedTitle ?? "Imported workout"} ·{" "}
                              {duplicate.importedType}
                            </p>
                            <p className="text-[12px] text-text-muted tabular-nums">
                              Strava: {formatActivityTime(duplicate.startedAt)} ·{" "}
                              {formatDuration(duplicate.durationSec)}
                            </p>
                            <p className="text-[12px] text-text-muted tabular-nums">
                              Manual: {duplicate.manualDate} · {duplicate.manualDurationMin} min
                              {duplicate.manualNotes ? ` · ${duplicate.manualNotes}` : ""}
                            </p>
                          </div>
                          <form action={mergeStravaDuplicateAction}>
                            <input
                              type="hidden"
                              name="importedWorkoutId"
                              value={duplicate.importedWorkoutId}
                            />
                            <input
                              type="hidden"
                              name="manualWorkoutId"
                              value={duplicate.manualWorkoutId}
                            />
                            <Button type="submit" variant="outline" size="sm">
                              Merge
                            </Button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </>
        )}
      </div>
    </Section>
  );
}
