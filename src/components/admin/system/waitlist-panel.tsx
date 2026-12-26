"use client";

import * as React from "react";
import { inviteEmailAction } from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/button";
import type { ReauthFlags } from "@/components/admin/re-auth-options";
import { ReauthMount } from "./reauth-mount";

export type WaitlistPanelEntry = {
  id: string;
  email: string;
  source: string;
  createdAt: string;
};

export type WaitlistPanelProps = {
  entries: WaitlistPanelEntry[];
  allowedEmails: string[];
  reauth: ReauthFlags;
};

const WAITLIST_DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatJoined(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return WAITLIST_DATE_FORMAT.format(date);
}

function AddToAllowlistButton({
  email,
  reauth,
}: {
  email: string;
  reauth: ReauthFlags;
}) {
  const [state, formAction, pending] = React.useActionState(inviteEmailAction, undefined);
  const [reauthOpen, setReauthOpen] = React.useState(false);
  React.useEffect(() => {
    if (state?.needsReauth) setReauthOpen(true);
  }, [state]);

  return (
    <>
      <form action={formAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="email" value={email} />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={pending}
          data-testid="system-waitlist-add"
        >
          {pending ? "Adding…" : "Add to allowlist"}
          <span className="sr-only"> for {email}</span>
        </Button>
        {state?.error ? (
          <span role="alert" className="text-[11px] leading-snug text-danger">
            {state.error}
          </span>
        ) : null}
      </form>
      <ReauthMount open={reauthOpen} onOpenChange={setReauthOpen} reauth={reauth} />
    </>
  );
}

export function WaitlistPanel({ entries, allowedEmails, reauth }: WaitlistPanelProps) {
  const allowed = React.useMemo(() => new Set(allowedEmails), [allowedEmails]);

  return (
    <div className="space-y-2" data-testid="system-waitlist">
      <p className="text-[12px] font-medium text-text-muted">
        Waitlist · {entries.length} {entries.length === 1 ? "entry" : "entries"}
      </p>
      {entries.length === 0 ? (
        <p className="text-[13px] text-text-muted">No one is on the waitlist yet.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {entries.map((entry) => {
            const onAllowlist = allowed.has(entry.email.toLowerCase());
            return (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 text-[13px]"
                data-testid="system-waitlist-row"
              >
                <div className="min-w-0">
                  <p className="break-all text-text">{entry.email}</p>
                  <p className="mt-0.5 text-[11px] tabular-nums text-text-muted">
                    {formatJoined(entry.createdAt)}
                    {entry.source && entry.source !== "landing" ? ` · ${entry.source}` : ""}
                  </p>
                </div>
                {onAllowlist ? (
                  <span className="text-[12px] text-text-muted">On allowlist</span>
                ) : (
                  <AddToAllowlistButton email={entry.email} reauth={reauth} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[12px] leading-snug text-text-muted">
        Adding an entry puts that email on the allowlist so it can sign up while sign-up mode is
        allowlist. The waitlist entry stays for reference.
      </p>
    </div>
  );
}
