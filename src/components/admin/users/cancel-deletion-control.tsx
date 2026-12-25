"use client";

import * as React from "react";
import { ReAuthDialog } from "@/components/admin/re-auth-dialog";
import type { ReauthFlags } from "@/components/admin/re-auth-options";
import { Button } from "@/components/ui/button";
import { cancelScheduledDeletionAction } from "@/server/admin/users/actions";
import { ConfirmAction } from "./confirm-action";

export function CancelScheduledDeletionControl({
  userId,
  email,
  reauth,
  hasRecentAuth,
}: {
  userId: string;
  email: string;
  reauth: ReauthFlags;
  hasRecentAuth: boolean;
}) {
  if (!hasRecentAuth) {
    return (
      <div className="space-y-3">
        <p className="max-w-[640px] text-[13px] leading-relaxed text-text-muted">
          Cancelling a scheduled deletion needs a fresh confirmation from you (within the last 10
          minutes). Confirm it&rsquo;s you first, then the cancel option appears.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ReAuthDialog
            {...reauth}
            title="Confirm it's you"
            description="Cancelling a scheduled deletion needs a fresh sign-in from the last 10 minutes."
            trigger={
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="admin-cancel-deletion-reauth"
              >
                Confirm it&rsquo;s you
              </Button>
            }
          />
          <Button type="button" variant="outline" size="sm" disabled>
            Cancel scheduled deletion
          </Button>
        </div>
      </div>
    );
  }

  return (
    <ConfirmAction
      triggerLabel="Cancel scheduled deletion"
      title={`Cancel the scheduled deletion of ${email}?`}
      description="The account stays and can sign in again."
      effect="The scheduled deletion and sign-out are cleared. Existing sessions stay signed out until the user signs in again."
      confirmLabel="Cancel deletion"
      successMessage="Scheduled deletion cancelled."
      testId="admin-cancel-deletion"
      onConfirm={() => cancelScheduledDeletionAction({ userId })}
    />
  );
}
