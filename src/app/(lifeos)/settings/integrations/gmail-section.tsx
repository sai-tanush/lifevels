import Link from "next/link";
import { Mail, RefreshCw } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { SetupDetails } from "@/components/lifeos/setup-details";
import { RedirectUriBlock } from "@/components/lifeos/redirect-uri";
import { Button } from "@/components/ui/button";
import type { GmailConnectionStatus } from "@/server/integrations/gmail";
import {
  checkGmailAlertsAction,
  disconnectGmailAction,
  saveGmailAutoAcceptAction,
  saveGmailSendersAction,
} from "./gmail-actions";

function formatSyncTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function EnvCode({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
      {children}
    </code>
  );
}

export function GmailSection({
  status,
  redirectUri,
  isOwner,
}: {
  status: GmailConnectionStatus | null;
  redirectUri: string;
  isOwner: boolean;
}) {
  if (!status || (!isOwner && !status.configured)) {
    return (
      <Section
        title="Gmail bank alerts"
        description="Turn bank transaction alert emails into transactions to review. Owner only, off by default."
      >
        <p className="text-[13px] text-text-muted">Not available on this server.</p>
      </Section>
    );
  }

  const gmail = status;

  return (
    <Section
      title="Gmail bank alerts"
      description="Turn bank transaction alert emails into transactions to review. Owner only, off by default."
    >
      <div className="max-w-[680px] space-y-5">
        <dl className="space-y-1.5 text-[13px]">
          <div className="flex flex-wrap gap-x-3 gap-y-0.5">
            <dt className="w-[136px] shrink-0 text-text-muted">Status</dt>
            <dd
              className="min-w-0 break-all text-text"
              title={gmail.accountEmail ?? undefined}
            >
              {!gmail.configured
                ? "Not set up"
                : gmail.needsReconnect
                  ? "Needs reconnect"
                  : gmail.connected
                    ? `Connected${gmail.accountEmail ? ` as ${gmail.accountEmail}` : ""}`
                    : "Not connected"}
            </dd>
          </div>
          {gmail.connected || gmail.needsReconnect ? (
            <>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                <dt className="w-[136px] shrink-0 text-text-muted">Last checked</dt>
                <dd className="text-text tabular-nums">
                  {gmail.lastSyncAt ? formatSyncTime(gmail.lastSyncAt) : "Not checked yet"}
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                <dt className="w-[136px] shrink-0 text-text-muted">To review</dt>
                <dd className="text-text">
                  {gmail.pendingCount > 0 ? (
                    <Link
                      href="/finance/alerts"
                      className="text-accent-text underline-offset-4 hover:underline"
                    >
                      Review {gmail.pendingCount} alert{gmail.pendingCount === 1 ? "" : "s"}
                    </Link>
                  ) : (
                    <span>No pending alerts</span>
                  )}
                </dd>
              </div>
              {gmail.lastSyncError ? (
                <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                  <dt className="w-[136px] shrink-0 text-text-muted">Last error</dt>
                  <dd className="min-w-0 break-words text-danger">{gmail.lastSyncError}</dd>
                </div>
              ) : null}
            </>
          ) : null}
        </dl>

        {isOwner ? (
          <SetupDetails>
            <p>
              Gmail alerts are off by default. Add <EnvCode>GOOGLE_CLIENT_ID</EnvCode>,{" "}
              <EnvCode>GOOGLE_CLIENT_SECRET</EnvCode> and{" "}
              <EnvCode>GMAIL_ALERTS_ENABLED=true</EnvCode> to <EnvCode>.env</EnvCode>, enable the
              Gmail API in Google Cloud and add the redirect URI below.
            </p>
            <p className="text-[12px]">
              Step-by-step instructions are in the README under &ldquo;Gmail bank alerts&rdquo;.
            </p>
            <RedirectUriBlock value={redirectUri} />
          </SetupDetails>
        ) : null}

        {!gmail.configured ? null : !gmail.connected ? (
          <div className="space-y-3">
            <p className="text-[13px] leading-relaxed text-text-muted">
              {gmail.needsReconnect
                ? "Gmail stopped accepting the saved access. Reconnect to keep checking for bank alerts."
                : "Connect your Gmail account to read only bank transaction alert emails. Tokens are encrypted at rest with your SESSION_SECRET."}
            </p>
            <Button asChild size="sm">
              <a href="/api/integrations/gmail/connect">
                {gmail.needsReconnect ? "Reconnect Gmail" : "Connect Gmail"}
              </a>
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <form action={checkGmailAlertsAction}>
                <Button type="submit" variant="outline" size="sm">
                  <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Check now
                </Button>
              </form>
              <form action={disconnectGmailAction} className="ml-auto">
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

            <div className="space-y-4 border-t border-border pt-5">
              <div>
                <h3 className="mb-1 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
                  Alert senders
                </h3>
                <p className="mb-3 text-[13px] leading-relaxed text-text-muted">
                  Only mail from these addresses with debit, credit or UPI words is checked. Bank
                  sender addresses may differ from the defaults; edit the list for your banks.
                </p>
                <form action={saveGmailSendersAction} className="space-y-3">
                  <label htmlFor="gmail-senders" className="sr-only">
                    Alert sender addresses
                  </label>
                  <textarea
                    id="gmail-senders"
                    name="senders"
                    rows={Math.min(10, Math.max(4, gmail.senders.length))}
                    defaultValue={gmail.senders.join("\n")}
                    spellCheck={false}
                    className="min-h-[112px] w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-[12px] text-text placeholder:text-text-muted focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" size="sm">
                      Save senders
                    </Button>
                    <span className="text-[12px] text-text-muted">One email address per line.</span>
                  </div>
                </form>
              </div>

              <div>
                <h3 className="mb-1 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
                  Auto-accept
                </h3>
                <p className="mb-3 text-[13px] leading-relaxed text-text-muted">
                  Off by default. New alerts from a checked sender are accepted straight away when
                  an account matches the last 4 digits; everything else waits for review.
                </p>
                <form action={saveGmailAutoAcceptAction} className="space-y-3">
                  <ul className="divide-y divide-border border-y border-border">
                    {gmail.senders.map((sender) => (
                      <li key={sender}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-[13px] text-text lg:min-h-9">
                          <input
                            type="checkbox"
                            name="autoAccept"
                            value={sender}
                            defaultChecked={gmail.autoAcceptSenders.includes(sender)}
                            className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                          />
                          <Mail
                            className="h-4 w-4 shrink-0 text-text-muted"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 break-all" title={sender}>
                            {sender}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <Button type="submit" size="sm" variant="outline">
                    Save auto-accept
                  </Button>
                </form>
              </div>

              <p className="text-[12px] leading-relaxed text-text-muted">
                Only parsed fields are stored; email bodies are never saved or logged. Gmail alerts
                use the restricted gmail.readonly scope and are meant for your own account.
              </p>
            </div>
          </>
        )}
      </div>
    </Section>
  );
}
