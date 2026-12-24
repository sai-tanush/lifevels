"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Section } from "@/components/lifeos/section";
import { useToast } from "@/components/lifeos/toast";
import { formatINR, parseAmount } from "@/lib/money";
import {
  createPocketAction,
  deletePocketAction,
  setPocketArchivedAction,
  updatePocketAction,
} from "@/app/(lifeos)/finance/actions";
import type { PocketBalanceView, PocketOwnership, PocketView } from "../types";
import { MoneyInput } from "../money-input";
import { paiseToInput } from "../utils";
import { pocketOwnerLabel } from "./account-utils";

function PocketSheet({
  open,
  onOpenChange,
  accountId,
  pocket,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
  pocket?: PocketView;
  onDone: (message: string) => void;
}) {
  const uid = React.useId();
  const ids = {
    name: `${uid}-name`,
    ownership: `${uid}-ownership`,
    opening: `${uid}-opening`,
    note: `${uid}-note`,
  };
  const [name, setName] = React.useState("");
  const [ownership, setOwnership] = React.useState<PocketOwnership>("mine");
  const [opening, setOpening] = React.useState("0");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(pocket?.name ?? "");
    setOwnership(pocket?.ownership ?? "mine");
    setOpening(pocket ? paiseToInput(pocket.openingPaise) : "0");
    setNote(pocket?.note ?? "");
    setError(null);
  }, [open, pocket]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    const raw = opening.trim();
    let openingPaise = 0;
    if (raw) {
      const parsed = parseAmount(raw, { allowZero: true });
      if (!parsed.ok) {
        setError(parsed.message);
        return;
      }
      openingPaise = parsed.paise;
    }
    setPending(true);
    setError(null);
    const payload = {
      name: name.trim(),
      ownership,
      openingPaise,
      note: note.trim() || null,
    };
    const result = pocket
      ? await updatePocketAction(pocket.id, payload)
      : await createPocketAction({ ...payload, accountId });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.message ?? (pocket ? "Part saved." : "Part added."));
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={pocket ? "Edit part" : "Add part"}
      description="A named part of this account."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={ids.name}>Name</Label>
          <Input
            id={ids.name}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Friends group"
            maxLength={60}
            required
            disabled={pending}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={ids.ownership}>Ownership</Label>
            <NativeSelect
              id={ids.ownership}
              value={ownership}
              onChange={(event) => setOwnership(event.target.value as PocketOwnership)}
              disabled={pending}
            >
              <option value="mine">Mine</option>
              <option value="others">Held for others</option>
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.opening}>Opening amount (₹)</Label>
            <MoneyInput
              id={ids.opening}
              value={opening}
              onChange={(next) => setOpening(next)}
              placeholder="0"
              disabled={pending}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.note}>Note</Label>
          <Input
            id={ids.note}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional"
            maxLength={200}
            disabled={pending}
          />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error ? (
            <span role="alert" className="mr-auto text-[12px] text-danger">
              {error}
            </span>
          ) : null}
          <Button type="submit" size="sm" className="h-11 lg:h-9" disabled={pending}>
            {pocket ? (
              <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            {pending ? "Saving…" : pocket ? "Save" : "Add part"}
          </Button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}

export function PocketsSection({
  accountId,
  pockets,
  unassignedPaise,
}: {
  accountId: string;
  pockets: PocketBalanceView[];
  unassignedPaise: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PocketView | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = React.useState<PocketView | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  function openAdd() {
    setEditing(undefined);
    setFormOpen(true);
  }

  function openEdit(pocket: PocketView) {
    setEditing(pocket);
    setFormOpen(true);
  }

  async function handleArchive(pocket: PocketView) {
    const result = await setPocketArchivedAction(pocket.id, !pocket.archived);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? (pocket.archived ? "Part restored." : "Part archived."));
    router.refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    const result = await deletePocketAction(deleteTarget.id);
    setDeleting(false);
    if (!result.ok) {
      setDeleteError(result.error);
      return;
    }
    setDeleteTarget(null);
    toast.success(result.message ?? "Part deleted.");
    router.refresh();
  }

  return (
    <Section
      title="Parts"
      description="Named money inside this account."
      action={
        pockets.length > 0 ? (
          <Button type="button" variant="outline" size="sm" className="h-11 lg:h-9" onClick={openAdd}>
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Add part
          </Button>
        ) : undefined
      }
    >
      {pockets.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No parts yet."
          description="Split this account into named parts."
          action={
            <Button type="button" size="sm" className="h-11 lg:h-9" onClick={openAdd}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Add part
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {pockets.map(({ pocket, balancePaise }) => (
            <li key={pocket.id} className="flex min-h-14 items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="truncate text-[14px] text-text">{pocket.name}</span>
                  <Badge>{pocketOwnerLabel(pocket.ownership)}</Badge>
                  {pocket.archived ? <Badge>Archived</Badge> : null}
                </div>
                {pocket.note ? (
                  <p className="mt-0.5 truncate text-[12px] text-text-muted">{pocket.note}</p>
                ) : null}
              </div>
              <span
                className={
                  balancePaise < 0
                    ? "shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums text-danger"
                    : "shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums text-text"
                }
              >
                {formatINR(balancePaise)}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Actions for ${pocket.name}`}
                    className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
                  >
                    <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => openEdit(pocket)}>
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void handleArchive(pocket)}>
                    {pocket.archived ? (
                      <ArchiveRestore className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Archive className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    {pocket.archived ? "Restore" : "Archive"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      setDeleteError(null);
                      setDeleteTarget(pocket);
                    }}
                    className="text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
          <li className="flex min-h-12 items-center justify-between gap-3 py-3">
            <span className="text-[14px] text-text-muted">Unassigned</span>
            <span
              className={
                unassignedPaise < 0
                  ? "text-[13px] font-medium tabular-nums text-danger"
                  : "text-[13px] font-medium tabular-nums text-text"
              }
            >
              {formatINR(unassignedPaise)}
            </span>
          </li>
        </ul>
      )}

      {pockets.length === 0 ? (
        <div className="mt-1 flex min-h-11 items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-[13px] text-text-muted">Unassigned</span>
          <span className="text-[13px] font-medium tabular-nums text-text">
            {formatINR(unassignedPaise)}
          </span>
        </div>
      ) : null}

      {unassignedPaise < 0 ? (
        <p role="status" className="mt-2 text-[12px] text-warning">
          Parts add up to more than the balance.
        </p>
      ) : null}

      <PocketSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        accountId={accountId}
        pocket={editing}
        onDone={(message) => {
          setFormOpen(false);
          toast.success(message);
          router.refresh();
        }}
      />

      <ResponsiveSheet
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : "Delete part"}
        description="Its money returns to Unassigned."
      >
        <div className="space-y-4">
          <p className="text-[13px] text-text-muted">
            Transactions in this part stay in the account, marked Unassigned.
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
              className="h-11 lg:h-9"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-11 lg:h-9"
              onClick={() => void confirmDelete()}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete part"}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </Section>
  );
}
