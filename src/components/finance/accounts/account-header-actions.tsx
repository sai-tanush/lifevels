"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Archive,
  ArchiveRestore,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { useToast } from "@/components/lifeos/toast";
import {
  deleteAccountAction,
  setAccountArchivedAction,
} from "@/app/(lifeos)/finance/actions";
import type { AccountView, PocketView } from "../types";
import { AccountSheet } from "./account-sheet";
import { MoveMoneySheet } from "./move-money-sheet";

export function AccountHeaderActions({
  account,
  pockets,
  otherAccounts,
  today,
}: {
  account: AccountView;
  pockets: PocketView[];
  otherAccounts: AccountView[];
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [editOpen, setEditOpen] = React.useState(false);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  async function handleToggleArchive() {
    const result = await setAccountArchivedAction(account.id, !account.archived);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? (account.archived ? "Account restored." : "Account archived."));
    router.refresh();
  }

  async function confirmDelete() {
    setDeleting(true);
    setDeleteError(null);
    const result = await deleteAccountAction(account.id);
    setDeleting(false);
    if (!result.ok) {
      setDeleteError(result.error);
      return;
    }
    toast.success(result.message ?? "Account deleted.");
    router.push("/finance/accounts");
    router.refresh();
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 md:h-9"
          onClick={() => setEditOpen(true)}
        >
          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Edit
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-11 md:h-9"
          onClick={() => setMoveOpen(true)}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Move money
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="More actions"
              className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-bg text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-9 md:w-9"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void handleToggleArchive()}>
              {account.archived ? (
                <ArchiveRestore className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              {account.archived ? "Restore" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-danger"
              onSelect={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Delete account
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AccountSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        account={{
          id: account.id,
          name: account.name,
          type: account.type,
          institution: account.institution,
          last4: account.last4 ?? null,
          openingBalancePaise: account.openingBalancePaise,
          openingDate: account.openingDate,
          color: account.color,
          note: account.note,
        }}
        today={today}
        onDone={(message) => {
          setEditOpen(false);
          toast.success(message);
          router.refresh();
        }}
      />

      <MoveMoneySheet
        open={moveOpen}
        onOpenChange={setMoveOpen}
        account={account}
        pockets={pockets}
        otherAccounts={otherAccounts}
        today={today}
        onDone={(message) => {
          setMoveOpen(false);
          toast.success(message);
          router.refresh();
        }}
      />

      <ResponsiveSheet
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${account.name}?`}
        description="Transfers to or from it are removed, and other balances change."
      >
        <div className="space-y-4">
          <p className="text-[13px] text-text-muted">
            Its transactions stay, without an account. Archiving keeps history and is usually
            better.
          </p>
          {deleteError ? (
            <p role="alert" className="text-[12px] text-danger">
              {deleteError}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 md:h-9"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-11 md:h-9"
              onClick={() => void confirmDelete()}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </>
  );
}
