"use client";

import * as React from "react";
import {
  disableUserAction,
  enableUserAction,
  resendUserVerificationAction,
  sendUserPasswordResetAction,
  signOutEverywhereAction,
} from "@/server/admin/users/actions";
import { ConfirmAction } from "./confirm-action";

export function UserAccessControls({
  userId,
  email,
  status,
  verified,
  verifiedDateLabel,
  hasPassword,
}: {
  userId: string;
  email: string;
  status: "active" | "disabled";
  verified: boolean;
  verifiedDateLabel: string;
  hasPassword: boolean;
}) {
  const active = status === "active";
  return (
    <div className="divide-y divide-border">
      <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-text">
            {active ? "Disable account" : "Enable account"}
          </p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-text-muted">
            {active
              ? "Blocks sign-in and ends every open session right away."
              : "Lets the account sign in again; previous sessions stay signed out."}
          </p>
        </div>
        <div className="shrink-0">
          {active ? (
            <ConfirmAction
              triggerLabel="Disable account"
              title={`Disable ${email}?`}
              description="The account is disabled immediately."
              effect="They won't be able to sign in, and every open session (browser and API token sessions) ends now. Their data stays untouched and you can enable the account again later."
              confirmLabel="Disable account"
              successMessage="Account disabled and signed out everywhere."
              destructive
              testId="admin-disable-user"
              onConfirm={() => disableUserAction({ userId })}
            />
          ) : (
            <ConfirmAction
              triggerLabel="Enable account"
              title={`Enable ${email}?`}
              description="The account can sign in again."
              effect="They can sign in again with their existing method. Sessions that were ended stay signed out until they sign in."
              confirmLabel="Enable account"
              successMessage="Account enabled."
              testId="admin-enable-user"
              onConfirm={() => enableUserAction({ userId })}
            />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 py-3 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-text">Sign out everywhere</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-text-muted">
            Ends every session on all devices. Password and data stay as they are.
          </p>
        </div>
        <div className="shrink-0">
          <ConfirmAction
            triggerLabel="Sign out everywhere"
            title={`Sign ${email} out everywhere?`}
            description="Every open browser session ends now."
            effect="All existing sessions for this user stop working on their next request. They can sign in again with their current password or Google."
            confirmLabel="Sign out everywhere"
            successMessage="Signed out on all devices."
            testId="admin-sign-out-everywhere"
            onConfirm={() => signOutEverywhereAction({ userId })}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 py-3 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-text">Resend verification email</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-text-muted">
            {verified
              ? `Email verified on ${verifiedDateLabel}.`
              : "Sends a fresh 24-hour confirmation link to this user."}
          </p>
        </div>
        <div className="shrink-0">
          {verified ? (
            <span className="text-[12px] text-text-muted">Already verified</span>
          ) : (
            <ConfirmAction
              triggerLabel="Resend verification"
              title={`Resend verification to ${email}?`}
              description="A new confirmation link is sent."
              effect="The previous unused confirmation link stops working. The new link is valid for 24 hours."
              confirmLabel="Send link"
              successMessage="Verification email queued."
              disabled={!active}
              testId="admin-resend-verification"
              onConfirm={() => resendUserVerificationAction({ userId })}
            />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 py-3 last:pb-0 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-text">Send password reset email</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-text-muted">
            {hasPassword
              ? "Sends a fresh 60-minute reset link to this user."
              : "This user signs in with Google and has no password."}
          </p>
        </div>
        <div className="shrink-0">
          {hasPassword ? (
            <ConfirmAction
              triggerLabel="Send reset email"
              title={`Send a password reset to ${email}?`}
              description="A new reset link is sent."
              effect="The previous unused reset link stops working. The new link is valid for 60 minutes; resetting the password signs out their other devices."
              confirmLabel="Send reset link"
              successMessage="Password reset email queued."
              disabled={!active}
              testId="admin-send-password-reset"
              onConfirm={() => sendUserPasswordResetAction({ userId })}
            />
          ) : (
            <span className="text-[12px] text-text-muted">Google-only account</span>
          )}
        </div>
      </div>
    </div>
  );
}
