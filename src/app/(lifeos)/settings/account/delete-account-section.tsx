"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccountAction } from "./actions";
import { clearOnboardingSession } from "@/lib/tours";

export function DeleteAccountSection({
  email,
  ownerBlocked,
  hasPassword,
}: {
  email: string;
  ownerBlocked: boolean;
  hasPassword: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [typedDelete, setTypedDelete] = React.useState("");
  const [state, formAction, pending] = React.useActionState(deleteAccountAction, undefined);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();
  const confirmed = hasPassword
    ? matches && password.length > 0
    : matches && typedDelete.trim().toUpperCase() === "DELETE";

  React.useEffect(() => {
    if (!open) {
      setTyped("");
      setPassword("");
      setTypedDelete("");
    }
  }, [open]);

  if (ownerBlocked) {
    return (
      <div className="max-w-[640px] space-y-2">
        <p className="text-[13px] leading-relaxed text-text-muted">
          You&rsquo;re the owner of this Lifevels. You can&rsquo;t delete your own account while
          other accounts exist, because you own the main database. Remove the other accounts first.
        </p>
        <Button type="button" variant="destructive" size="sm" disabled>
          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Delete my account
        </Button>
      </div>
    );
  }

  return (
    <>
      <p className="mb-3 max-w-[640px] text-[13px] leading-relaxed text-text-muted">
        Your account is deleted 24 hours after you confirm. Sign in before then to cancel.
      </p>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button type="button" variant="destructive" size="sm">
            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Delete my account
          </Button>
        }
        title="Delete your account in 24 hours"
        description="Your account is deleted 24 hours after you confirm. Sign in before then to cancel."
      >
        <form action={formAction} className="space-y-4" onSubmit={() => clearOnboardingSession()}>
          <p className="text-[13px] leading-relaxed text-text-muted">
            Your account is deleted 24 hours after you confirm. Sign in before then to cancel. Every
            task, goal, transaction, workout and setting in your account will then be removed. Type{" "}
            <span className="break-all font-medium text-text" title={email}>
              {email}
            </span>
            {hasPassword ? " and your current password" : " and DELETE"} to confirm.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="delete-account-email">Email</Label>
            <Input
              id="delete-account-email"
              name="email"
              type="email"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              disabled={pending}
              placeholder={email}
            />
          </div>
          {hasPassword ? (
            <div className="space-y-1.5">
              <Label htmlFor="delete-account-password">Current password</Label>
              <Input
                id="delete-account-password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={pending}
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="delete-account-delete">Type DELETE</Label>
              <Input
                id="delete-account-delete"
                name="confirmDelete"
                type="text"
                autoComplete="off"
                value={typedDelete}
                onChange={(event) => setTypedDelete(event.target.value)}
                disabled={pending}
                placeholder="DELETE"
              />
            </div>
          )}
          {state?.error ? (
            <p role="alert" className="text-[13px] leading-snug text-danger">
              {state.error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" size="sm" disabled={!confirmed || pending}>
              {pending ? "Scheduling…" : "Schedule deletion"}
            </Button>
          </div>
        </form>
      </ResponsiveSheet>
    </>
  );
}
