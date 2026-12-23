"use client";

import * as React from "react";
import { loginAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/auth/password-field";

export function OwnerPasswordForm({ next }: { next: string }) {
  const [state, formAction, pending] = React.useActionState(loginAction, undefined);
  const errorId = "owner-login-error";

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <PasswordField
        id="owner-password"
        name="password"
        label="Owner password"
        autoComplete="current-password"
        autoFocus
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
        {pending ? "Signing in…" : "Sign in with owner password"}
      </Button>
    </form>
  );
}
