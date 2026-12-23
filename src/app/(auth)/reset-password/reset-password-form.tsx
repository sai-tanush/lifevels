"use client";

import * as React from "react";
import Link from "next/link";
import { PASSWORD_HINT, passwordPolicyError } from "@/lib/auth/password-policy";
import { resetPasswordAction } from "@/server/actions/auth-email";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/auth/password-field";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = React.useActionState(resetPasswordAction, undefined);
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const livePolicyError = password ? passwordPolicyError(password) : null;
  const errorId = "reset-error";
  const hintId = "reset-password-hint";

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <PasswordField
        id="reset-password"
        name="password"
        label="New password"
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        required
        disabled={pending}
        invalid={Boolean(livePolicyError || state?.error)}
        describedBy={hintId + (state?.error ? ` ${errorId}` : "")}
      />
      <p
        id={hintId}
        aria-live="polite"
        className={
          livePolicyError
            ? "text-[12px] leading-snug text-danger"
            : "text-[12px] leading-snug text-text-muted"
        }
      >
        {livePolicyError ?? PASSWORD_HINT}
      </p>
      <PasswordField
        id="reset-confirm-password"
        name="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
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
        {pending ? "Saving…" : "Reset password"}
      </Button>
      <p className="text-center text-[12px] text-text-muted">
        <Link href="/forgot-password" className="text-accent-text underline-offset-2 hover:underline">
          Request a new link
        </Link>
        {" · "}
        <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
