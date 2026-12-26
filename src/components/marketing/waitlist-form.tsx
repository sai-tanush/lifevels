"use client";

import * as React from "react";
import type { JSX } from "react";
import Link from "next/link";
import { joinWaitlist } from "@/server/system/waitlist-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { emailRank } from "@/components/marketing/chrome-motion";

export function WaitlistForm(): JSX.Element {
  const [state, formAction, pending] = React.useActionState(joinWaitlist, undefined);
  const errorId = "waitlist-error";
  const hintId = "waitlist-hint";
  const succeeded = Boolean(state?.ok && state.message);

  React.useEffect(() => {
    if (!succeeded) return;
    window.dispatchEvent(new Event("waitlist:success"));
  }, [succeeded]);

  if (state?.ok && state.message) {
    return (
      <div className="w-full">
        <p
          role="status"
          aria-live="polite"
          data-testid="waitlist-success"
          className="border-l-2 border-success pl-3 text-[14px] leading-relaxed text-text"
        >
          {state.message}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <form action={formAction} className="space-y-2" data-testid="waitlist-form">
        <input type="hidden" name="source" value="landing" />
        <div className="space-y-1.5">
          <Label htmlFor="waitlist-email">Email</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="waitlist-email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
              required
              disabled={pending}
              aria-invalid={state?.error ? true : undefined}
              aria-describedby={state?.error ? `${hintId} ${errorId}` : hintId}
              onChange={(event) => {
                const rank = emailRank(event.currentTarget.value);
                window.dispatchEvent(
                  new CustomEvent<{ rank: number }>("waitlist:progress", { detail: { rank } }),
                );
              }}
              className="sm:flex-1"
            />
            <Button
              type="submit"
              disabled={pending}
              data-testid="waitlist-submit"
              className="sm:shrink-0 active:opacity-100 disabled:opacity-50"
            >
              {pending ? "Joining…" : "Join the waitlist"}
            </Button>
          </div>
        </div>
        <p id={hintId} className="text-[12px] leading-snug text-text-muted">
          We store this address to plan invites. No newsletter, and it is never sold.
        </p>
        {state?.error ? (
          <p
            id={errorId}
            role="alert"
            aria-live="assertive"
            data-testid="waitlist-error"
            className="text-[13px] leading-snug text-danger"
          >
            {state.error}
            {state.signupOpen ? (
              <>
                {" "}
                <Link
                  href="/signup"
                  className="landing-link font-medium text-accent-text"
                >
                  Create an account
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
      </form>
    </div>
  );
}
