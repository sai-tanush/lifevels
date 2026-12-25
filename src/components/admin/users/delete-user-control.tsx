"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ReAuthDialog } from "@/components/admin/re-auth-dialog";
import type { ReauthFlags } from "@/components/admin/re-auth-options";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteUserAction } from "@/server/admin/users/actions";

export function DeleteUserControl({
  userId,
  email,
  displayName,
  reauth,
  hasRecentAuth,
}: {
  userId: string;
  email: string;
  displayName: string;
  reauth: ReauthFlags;
  hasRecentAuth: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirmEmail, setConfirmEmail] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const matched = confirmEmail.trim().toLowerCase() === email.trim().toLowerCase();

  React.useEffect(() => {
    if (!open) {
      setConfirmEmail("");
      setError(null);
    }
  }, [open]);

  async function submit() {
    if (!matched) return;
    setPending(true);
    setError(null);
    try {
      const result = await deleteUserAction({ userId, confirmEmail });
      if (result.ok) {
        setOpen(false);
        router.push("/admin/users?deleted=1");
        router.refresh();
      } else {
        setError(result.error ?? "Couldn't delete this user. Try again.");
      }
    } catch {
      setError("Couldn't delete this user. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (!hasRecentAuth) {
    return (
      <div className="space-y-3">
        <p className="max-w-[640px] text-[13px] leading-relaxed text-text-muted">
          Deleting a user needs a fresh confirmation from you (within the last 10 minutes).
          Confirm it&rsquo;s you first, then the delete option appears.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ReAuthDialog
            {...reauth}
            title="Confirm it's you"
            description="Deleting a user needs a fresh sign-in from the last 10 minutes."
            trigger={
              <Button type="button" variant="outline" size="sm" data-testid="admin-delete-reauth">
                Confirm it&rsquo;s you
              </Button>
            }
          />
          <Button type="button" variant="destructive" size="sm" disabled>
            Delete user
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3">
        <p className="max-w-[640px] text-[13px] leading-relaxed text-text-muted">
          Permanently removes the account, sign-in credentials, tokens and their database file.
          Deliver the existing export first: the user downloads it from Settings → Account →
          Download my data (JSON or CSV) before deletion.
        </p>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          data-testid="admin-delete-open"
          onClick={() => setOpen(true)}
        >
          Delete user
        </Button>
      </div>
      <ResponsiveSheet
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
        }}
        title={`Delete ${displayName}?`}
        description="This is permanent and can't be undone."
      >
        <div className="space-y-3">
          <div className="rounded-md border border-border bg-bg-subtle px-3 py-2.5 text-[12px] leading-relaxed text-text-muted">
            <p className="font-medium text-text">Offer the existing export first</p>
            <p className="mt-1">
              The existing export is under Settings → Account → Download my data (JSON / CSV).
              It can&rsquo;t be downloaded by an admin; ask the user to save it before you
              continue.
            </p>
          </div>
          <p className="text-[13px] leading-relaxed text-text-muted">
            Deleting removes the account row, password, email links, API tokens and the user&rsquo;s
            database file. A confirmation email is queued for the account address. This can&rsquo;t
            be undone.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="admin-delete-confirm-email">Type {email} to confirm</Label>
            <Input
              id="admin-delete-confirm-email"
              type="email"
              autoComplete="off"
              value={confirmEmail}
              onChange={(event) => setConfirmEmail(event.target.value)}
              placeholder={email}
              disabled={pending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "admin-delete-error" : undefined}
            />
          </div>
          {error ? (
            <p id="admin-delete-error" role="alert" className="text-[13px] leading-snug text-danger">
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
              variant="destructive"
              size="sm"
              disabled={pending || !matched}
              data-testid="admin-delete-confirm"
              onClick={submit}
            >
              {pending ? "Deleting…" : "Delete permanently"}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </>
  );
}
