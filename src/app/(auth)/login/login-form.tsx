"use client";

import * as React from "react";
import Link from "next/link";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { loginEmailAction } from "@/server/actions/auth-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordField } from "@/components/auth/password-field";
import { ResendVerificationForm } from "@/components/auth/resend-verification-form";

export function LoginForm({
  next,
  autoFocus = true,
  showLinks = true,
}: {
  next: string;
  autoFocus?: boolean;
  showLinks?: boolean;
}) {
  const [state, formAction, pending] = React.useActionState(loginEmailAction, undefined);
  const [email, setEmail] = React.useState("");
  const errorId = "login-error";
  const needsVerification = state?.error === AUTH_MESSAGES.unverifiedEmail;

  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div className="space-y-1.5">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoFocus={autoFocus}
          required
          disabled={pending}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? errorId : undefined}
        />
      </div>
      <PasswordField
        id="login-password"
        name="password"
        label="Password"
        autoComplete="current-password"
        required
        disabled={pending}
        invalid={Boolean(state?.error)}
        describedBy={state?.error ? errorId : undefined}
      />
      {state?.error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      {showLinks ? (
        <div className="flex items-center justify-between gap-3 text-[12px]">
          <Link
            href="/forgot-password"
            className="text-text-muted underline-offset-2 hover:text-text hover:underline"
          >
            Forgot password?
          </Link>
          <Link
            href="/signup"
            className="font-medium text-accent-text underline-offset-2 hover:underline"
          >
            Create account
          </Link>
        </div>
      ) : null}
      </form>
      {needsVerification ? (
        <div className="rounded-md bg-bg-subtle p-3">
          <p className="mb-2 text-[12px] leading-snug text-text-muted">
            We can send a new confirmation link to this address.
          </p>
          <ResendVerificationForm email={email.trim()} idPrefix="login-resend" />
        </div>
      ) : null}
    </div>
  );
}
