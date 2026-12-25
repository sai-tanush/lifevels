// STUB: replaced by lane B
"use client";

import type { JSX } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function WaitlistForm(): JSX.Element {
  return (
    <form
      className="flex w-full max-w-[420px] flex-col gap-2 sm:flex-row"
      aria-label="Join the waitlist"
    >
      <label htmlFor="waitlist-email" className="sr-only">
        Email address
      </label>
      <Input
        id="waitlist-email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        disabled
      />
      <Button type="submit" disabled>
        Join waitlist
      </Button>
    </form>
  );
}
