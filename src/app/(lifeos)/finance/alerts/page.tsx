import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, RefreshCw, Settings } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { AlertInbox } from "@/components/finance/alerts/alert-inbox";
import { Button } from "@/components/ui/button";
import { getGmailAccess, getGmailConnectionStatus } from "@/server/integrations/gmail";
import { listPendingAlerts } from "@/server/services/alerts/inbox";
import { listAccounts } from "@/server/services/accounts";
import { listCategories } from "@/server/services/finance";
import { checkGmailNowAction } from "./actions";

export const metadata: Metadata = { title: "Alerts to review · Finance" };
export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  gmail_not_configured:
    "Gmail alerts are not set up. Add Google client credentials in .env and restart.",
  gmail_reconnect: "Gmail access was revoked. Reconnect Gmail in Settings → Integrations.",
  gmail_sync: "Could not check Gmail right now. Try again.",
};

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function FinanceAlertsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await getGmailAccess();
  if (!access.allowed) notFound();

  const params = await searchParams;
  const [status, alerts, accountRows, categoryRows] = await Promise.all([
    getGmailConnectionStatus(),
    listPendingAlerts(),
    listAccounts(),
    listCategories(),
  ]);

  const synced = firstParam(params.synced) === "1";
  const added = firstParam(params.added) ?? "0";
  const unreadable = firstParam(params.unreadable) ?? "0";
  const accepted = firstParam(params.accepted) ?? "0";
  const errorKey = firstParam(params.error);
  const errorMessage = errorKey ? ERROR_MESSAGES[errorKey] ?? "Something went wrong." : null;
  const successMessage = synced
    ? `Gmail checked: ${added} alert${added === "1" ? "" : "s"} added${unreadable !== "0" ? `, ${unreadable} couldn't be read` : ""}${accepted !== "0" ? `, ${accepted} auto-accepted` : ""}.`
    : null;

  const accounts = accountRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    last4: row.last4,
  }));
  const categories = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));

  return (
    <Page>
      <PageHeader
        icon={Mail}
        title="Alerts to review"
        description="Bank alert emails turned into transactions. Accept, edit or ignore each one."
        actions={
          <>
            {status.connected ? (
              <form action={checkGmailNowAction}>
                <Button type="submit" variant="outline" size="sm" className="h-11 md:h-9">
                  <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Check now
                </Button>
              </form>
            ) : null}
            <Button asChild variant="ghost" size="sm" className="h-11 md:h-9">
              <Link href="/settings/integrations">
                <Settings className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Gmail settings
              </Link>
            </Button>
          </>
        }
      />
      <FinanceNav />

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

      {!status.configured ? (
        <div className="mb-8 max-w-[680px] space-y-3">
          <p className="text-[13px] leading-relaxed text-text-muted">
            Gmail alerts are not set up yet. Add the Google OAuth client and{" "}
            <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
              GMAIL_ALERTS_ENABLED=true
            </code>{" "}
            to <code className="font-mono text-[12px] text-text">.env</code>, then connect Gmail in
            Settings → Integrations.
          </p>
        </div>
      ) : status.needsReconnect || !status.connected ? (
        <div className="mb-8 max-w-[680px] space-y-3">
          <p className="text-[13px] leading-relaxed text-text-muted">
            {status.needsReconnect
              ? "Gmail stopped accepting the saved access. Reconnect Gmail to keep checking for alerts."
              : "Connect Gmail in Settings → Integrations to start checking for bank alerts."}
          </p>
          <Button asChild size="sm" className="h-11 md:h-9">
            <a href="/api/integrations/gmail/connect">
              {status.needsReconnect ? "Reconnect Gmail" : "Connect Gmail"}
            </a>
          </Button>
        </div>
      ) : null}

      <AlertInbox
        alerts={alerts}
        accounts={accounts}
        categories={categories}
        senders={status.senders}
        autoAcceptSenders={status.autoAcceptSenders}
        connected={status.connected}
        needsReconnect={status.needsReconnect}
      />
    </Page>
  );
}
