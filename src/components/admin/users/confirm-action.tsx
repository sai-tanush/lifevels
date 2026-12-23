"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";

export type ActionResult = { ok?: boolean; error?: string };

/**
 * A single control with a plain confirm step: the trigger opens a sheet that
 * states the effect, then the confirm button runs the server action.
 */
export function ConfirmAction({
  label,
  triggerLabel,
  ariaLabel,
  title,
  description,
  effect,
  confirmLabel,
  successMessage,
  onConfirm,
  variant = "outline",
  destructive = false,
  disabled = false,
  testId,
}: {
  label?: string;
  triggerLabel?: string;
  ariaLabel?: string;
  title: string;
  description?: string;
  effect: string;
  confirmLabel: string;
  successMessage: string;
  onConfirm: () => Promise<ActionResult>;
  variant?: "default" | "outline" | "ghost" | "secondary" | "destructive";
  destructive?: boolean;
  disabled?: boolean;
  testId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const result = await onConfirm();
      if (result.ok) {
        setDone(successMessage);
        setOpen(false);
        router.refresh();
      } else {
        setError(result.error ?? "Something went wrong. Try again.");
      }
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Button
        type="button"
        variant={variant}
        size="sm"
        aria-label={ariaLabel}
        data-testid={testId}
        disabled={disabled}
        onClick={() => {
          setError(null);
          setDone(null);
          setOpen(true);
        }}
      >
        {triggerLabel ?? label}
      </Button>
      {done ? (
        <span role="status" className="text-[12px] leading-snug text-text-muted">
          {done}
        </span>
      ) : null}
      <ResponsiveSheet
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (!next) setError(null);
        }}
        title={title}
        description={description}
      >
        <div className="space-y-3">
          <p className="text-[13px] leading-relaxed text-text-muted">{effect}</p>
          {error ? (
            <p role="alert" className="text-[13px] leading-snug text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={destructive ? "destructive" : "default"}
              size="sm"
              disabled={pending}
              data-testid="admin-confirm-action"
              onClick={submit}
            >
              {pending ? "Working…" : confirmLabel}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </div>
  );
}
