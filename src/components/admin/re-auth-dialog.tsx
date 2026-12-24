"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { reauthAction } from "@/server/actions/admin-reauth";
import { PasswordField } from "@/components/auth/password-field";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";

/**
 * Fresh sign-in prompt for destructive admin actions. Owners confirm with
 * either their account password or the configured owner password, and the
 * server stores a 10-minute signed httpOnly recent-auth cookie.
 */
export function ReAuthDialog({
  hasPassword,
  trigger,
  title = "Confirm it's you",
  description = "Admin changes need a fresh sign-in from the last 10 minutes.",
  open: controlledOpen,
  onOpenChange,
}: {
  hasPassword: boolean;
  trigger?: React.ReactNode;
  title?: string;
  description?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [state, formAction, pending] = React.useActionState(reauthAction, undefined);
  const errorId = "admin-reauth-error";

  React.useEffect(() => {
    if (!state?.ok) return;
    setOpen(false);
    router.refresh();
  }, [state?.ok, router, setOpen]);

  return (
    <ResponsiveSheet
      trigger={
        trigger ?? (
          <Button type="button" variant="outline" size="sm">
            Confirm it&rsquo;s you
          </Button>
        )
      }
      title={title}
      description={description}
      open={open}
      onOpenChange={setOpen}
    >
      <form action={formAction} className="space-y-4 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:px-5 md:pb-5">
        <p className="text-[13px] leading-relaxed text-text-muted">
          Enter your password to confirm it&rsquo;s you.
          {hasPassword ? null : " Use the owner password for this server."}
        </p>
        <PasswordField
          id="admin-reauth-password"
          name="password"
          label="Password"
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
          {pending ? "Confirming…" : "Confirm"}
        </Button>
      </form>
    </ResponsiveSheet>
  );
}
