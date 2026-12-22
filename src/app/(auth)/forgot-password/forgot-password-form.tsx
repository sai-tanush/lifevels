"use client";

import * as React from "react";
import Link from "next/link";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { requestPasswordResetAction } from "@/server/actions/auth-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = React.useActionState(requestPasswordResetAction, undefined);
  const [email, setEmail] = React.useState("");
  const errorId = "forgot-error";

  if (state?.ok) {
    return (
      <div className="space-y-4 text-center">
        <p role="status" className="text-[13px] leading-relaxed text-text-muted">
          {AUTH_MESSAGES.forgotSame}
        </p>
        <p className="text-[12px] text-text-muted">
          <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="forgot-email">Email</Label>
        <Input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          disabled={pending}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? errorId : undefined}
        />
      </div>
      {state?.error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
      <p className="text-center text-[12px] text-text-muted">
        <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
