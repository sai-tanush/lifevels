"use client";

import * as React from "react";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { resendVerificationAction } from "@/server/actions/auth-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ResendVerificationForm({
  email,
  submitLabel = "Resend link",
  idPrefix = "resend",
}: {
  email?: string;
  submitLabel?: string;
  idPrefix?: string;
}) {
  const [state, formAction, pending] = React.useActionState(resendVerificationAction, undefined);
  const [typedEmail, setTypedEmail] = React.useState("");
  const errorId = `${idPrefix}-error`;
  const statusId = `${idPrefix}-status`;
  const fieldId = `${idPrefix}-email`;

  return (
    <form action={formAction} className="space-y-3">
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={fieldId}>Email</Label>
          <Input
            id={fieldId}
            name="email"
            type="email"
            autoComplete="email"
            value={typedEmail}
            onChange={(event) => setTypedEmail(event.target.value)}
            required
            disabled={pending}
            aria-invalid={state?.error ? true : undefined}
            aria-describedby={state?.error ? errorId : undefined}
          />
        </div>
      )}
      <Button type="submit" variant="outline" className="w-full" disabled={pending}>
        {pending ? "Sending…" : submitLabel}
      </Button>
      {state?.error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p id={statusId} role="status" className="text-[13px] leading-snug text-text-muted">
          {AUTH_MESSAGES.resendSame}
        </p>
      ) : null}
    </form>
  );
}
