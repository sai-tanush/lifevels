"use client";

import * as React from "react";
import { retryEmailAction } from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/button";
import type { ReauthFlags } from "@/components/admin/re-auth-options";
import { ReauthMount } from "./reauth-mount";

export function RetryEmailButton({
  id,
  maskedEmail,
  reauth,
}: {
  id: string;
  maskedEmail: string;
  reauth: ReauthFlags;
}) {
  const [state, formAction, pending] = React.useActionState(retryEmailAction, undefined);
  const [reauthOpen, setReauthOpen] = React.useState(false);

  React.useEffect(() => {
    if (state?.needsReauth) setReauthOpen(true);
  }, [state]);

  return (
    <>
      <form action={formAction} className="flex flex-col items-start gap-1">
        <input type="hidden" name="id" value={id} />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={pending}
          aria-label={`Retry email to ${maskedEmail}`}
          data-testid="system-email-retry"
        >
          {pending ? "Queuing…" : "Retry"}
        </Button>
        {state?.error ? (
          <span role="alert" className="text-[11px] leading-snug text-danger">
            {state.error}
          </span>
        ) : null}
        {state?.message ? (
          <span role="status" className="text-[11px] leading-snug text-text-muted">
            {state.message}
          </span>
        ) : null}
      </form>
      <ReauthMount open={reauthOpen} onOpenChange={setReauthOpen} reauth={reauth} />
    </>
  );
}
