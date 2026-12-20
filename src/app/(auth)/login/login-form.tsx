"use client";

import * as React from "react";
import { loginAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ next, disabled = false }: { next: string; disabled?: boolean }) {
  const [state, formAction, pending] = React.useActionState(loginAction, undefined);
  const errorId = "login-error";

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          disabled={disabled || pending}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? errorId : undefined}
        />
      </div>
      {state?.error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={disabled || pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
