"use client";

import * as React from "react";
import Link from "next/link";
import { verifyEmailAction } from "@/server/actions/auth-email";
import { Button } from "@/components/ui/button";

export function VerifyEmailForm({ token }: { token: string }) {
  const [state, formAction, pending] = React.useActionState(verifyEmailAction, undefined);
  const errorId = "verify-error";

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Confirming…" : "Confirm email"}
      </Button>
      {state?.error ? (
        <div className="space-y-2 text-center">
          <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
            {state.error}
          </p>
          <p className="text-[12px] text-text-muted">
            <Link
              href="/verify-email"
              className="text-accent-text underline-offset-2 hover:underline"
            >
              Send a new link
            </Link>
          </p>
        </div>
      ) : null}
    </form>
  );
}
