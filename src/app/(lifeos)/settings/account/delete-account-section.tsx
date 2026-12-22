"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccountAction } from "./actions";

export function DeleteAccountSection({
  email,
  ownerBlocked,
}: {
  email: string;
  ownerBlocked: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [state, formAction, pending] = React.useActionState(deleteAccountAction, undefined);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  React.useEffect(() => {
    if (!open) {
      setTyped("");
    }
  }, [open]);

  if (ownerBlocked) {
    return (
      <div className="max-w-[640px] space-y-2">
        <p className="text-[13px] leading-relaxed text-text-muted">
          You&rsquo;re the owner of this Planvell. You can&rsquo;t delete your own account while
          other accounts exist, because you own the main database. Remove the other accounts
          first.
        </p>
        <Button type="button" variant="destructive" size="sm" disabled>
          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Delete my account
        </Button>
      </div>
    );
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button type="button" variant="destructive" size="sm">
          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Delete my account
        </Button>
      }
      title="Delete your account"
      description="This permanently deletes your data. It can't be undone."
    >
      <form action={formAction} className="space-y-4">
        <p className="text-[13px] leading-relaxed text-text-muted">
          Every task, goal, transaction, workout and setting in your account will be removed.
          Type{" "}
          <span className="break-all font-medium text-text" title={email}>{email}</span> to confirm.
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
          <Button type="submit" variant="destructive" size="sm" disabled={!matches || pending}>
            {pending ? "Deleting…" : "Delete forever"}
          </Button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
