"use client";

import * as React from "react";
import { runJobAction } from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/button";

export function RunJobButton({ name }: { name: string }) {
  const [state, formAction, pending] = React.useActionState(runJobAction, undefined);
  return (
    <form action={formAction} className="flex flex-col items-start gap-1">
      <input type="hidden" name="name" value={name} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pending}
        aria-label={`Run ${name} now`}
        data-testid={`system-job-run-${name}`}
      >
        {pending ? "Running…" : "Run now"}
      </Button>
      {state?.error ? (
        <span role="alert" className="text-[11px] leading-snug text-danger">
          {state.error}
        </span>
      ) : null}
      {state?.message ? (
        <span role="status" className="text-[11px] leading-snug text-text-muted">
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
