"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { reauthAction } from "@/server/actions/admin-reauth";
import { PasswordField } from "@/components/auth/password-field";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { reauthGoogleHref, resolveReauthOptions } from "./re-auth-options";

function introCopy(
  options: ReturnType<typeof resolveReauthOptions>,
  storedPassword: boolean,
): string {
  if (options.passwordAvailable && options.googleAvailable) {
    return options.ownerPasswordHint
      ? "Enter the owner password for this server, or confirm with Google."
      : "Enter your password, or confirm with Google.";
  }
  if (options.passwordAvailable) {
    if (!options.ownerPasswordHint) return "Enter your password to confirm it’s you.";
    return storedPassword
      ? "Enter your password to confirm it’s you."
      : "Enter your password to confirm it’s you. Use the owner password for this server.";
  }
  if (options.googleAvailable) return "Confirm with Google to verify it’s you.";
  return "No confirmation method is available. Set a password or configure Google sign-in.";
}

/**
 * Fresh sign-in prompt for destructive admin actions. Owners confirm with
 * their account password, the configured owner password, or Google; the
 * server stores a 10-minute signed httpOnly recent-auth cookie.
 */
export function ReAuthDialog({
  hasPassword,
  ownerPasswordConfigured = false,
  googleSignInConfigured = true,
  trigger,
  title = "Confirm it's you",
  description = "Admin changes need a fresh sign-in from the last 10 minutes.",
  open: controlledOpen,
  onOpenChange,
}: {
  hasPassword: boolean;
  ownerPasswordConfigured?: boolean;
  googleSignInConfigured?: boolean;
  trigger?: React.ReactNode;
  title?: string;
  description?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [state, formAction, pending] = React.useActionState(reauthAction, undefined);
  const errorId = "admin-reauth-error";
  const options = resolveReauthOptions({
    hasPassword,
    ownerPasswordConfigured,
    googleSignInConfigured,
  });
  const googleHref = reauthGoogleHref(pathname || "/admin");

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
      <div className="space-y-4 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:px-5 md:pb-5">
        <p className="text-[13px] leading-relaxed text-text-muted">
          {introCopy(options, hasPassword)}
        </p>
        {options.passwordAvailable ? (
          <form action={formAction} className="space-y-4">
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
        ) : null}
        {options.googleAvailable ? (
          <Button asChild variant={options.passwordAvailable ? "outline" : "default"} className="w-full">
            <a href={googleHref} data-testid="admin-reauth-google">
              Confirm with Google
            </a>
          </Button>
        ) : null}
      </div>
    </ResponsiveSheet>
  );
}
