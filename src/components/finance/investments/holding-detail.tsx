"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Section } from "@/components/lifeos/section";
import { ShowMore } from "@/components/lifeos/show-more";
import { StatTile } from "@/components/lifeos/stat-tile";
import { useToast } from "@/components/lifeos/toast";
import { formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { MoneyInput } from "@/components/finance/money-input";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { paiseToInput, parseAmountToPaise } from "@/components/finance/utils";
import {
  addMoneyToHoldingAction,
  deleteHoldingAction,
  deleteValuationAction,
  setHoldingArchivedAction,
  updateHoldingAction,
  upsertValuationAction,
  withdrawFromHoldingAction,
} from "@/app/(lifeos)/finance/investments/actions";
import { HoldingForm } from "./holding-form";
import { HoldingValueChart } from "./holding-value-chart";
import {
  isValuationStale,
  valuationUpdatedLabel,
  type HoldingTimelinePoint,
} from "./investment-utils";
import type {
  AccountOption,
  HoldingItem,
  HoldingTransferItem,
  PocketOption,
  ValuationItem,
} from "./types";

function transferCopy(transfer: HoldingTransferItem, holdingId: string): string {
  const fromHolding = transfer.fromHoldingId === holdingId;
  if (fromHolding) {
    return transfer.toAccountName ? `To ${transfer.toAccountName}` : "Withdrawn";
  }
  if (!transfer.fromAccountId) return "From outside the app";
  const source = transfer.fromAccountName ?? "Account";
  return transfer.fromPocketName ? `From ${source} · ${transfer.fromPocketName}` : `From ${source}`;
}

function TransferForm({
  mode,
  holdingId,
  today,
  accounts,
  pockets,
  onDone,
  onCancel,
}: {
  mode: "add" | "withdraw";
  holdingId: string;
  today: string;
  accounts: AccountOption[];
  pockets: PocketOption[];
  onDone: (message?: string) => void;
  onCancel: () => void;
}) {
  const id = React.useId();
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(today);
  const [accountId, setAccountId] = React.useState("");
  const [pocketId, setPocketId] = React.useState("");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const accountPockets = pockets.filter((pocket) => pocket.accountId === accountId);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPaise = parseAmountToPaise(amount);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter an amount above zero.");
      return;
    }
    if (mode === "withdraw" && !accountId) {
      setError("Choose an account.");
      return;
    }
    setPending(true);
    setError(null);
    const result =
      mode === "add"
        ? await addMoneyToHoldingAction({
            holdingId,
            date,
            amountPaise,
            sourceAccountId: accountId || null,
            sourcePocketId: accountId ? pocketId || null : null,
            note: note.trim() || null,
          })
        : await withdrawFromHoldingAction({
            holdingId,
            date,
            amountPaise,
            toAccountId: accountId,
            note: note.trim() || null,
          });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.message);
  }

  const actionLabel = mode === "add" ? "Add money" : "Withdraw";

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-amount`}>Amount (₹)</Label>
          <MoneyInput
            id={`${id}-amount`}
            value={amount}
            onChange={setAmount}
            placeholder="0"
            required
            autoFocus
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-date`}>Date</Label>
          <Input
            id={`${id}-date`}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
            disabled={pending}
          />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`${id}-account`}>{mode === "add" ? "From" : "To"}</Label>
          <NativeSelect
            id={`${id}-account`}
            value={accountId}
            onChange={(event) => {
              setAccountId(event.target.value);
              setPocketId("");
            }}
            required={mode === "withdraw"}
            disabled={pending}
          >
            {mode === "add" ? <option value="">Outside the app</option> : null}
            {mode === "withdraw" ? <option value="">Choose an account</option> : null}
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        {mode === "add" && accountId && accountPockets.length > 0 ? (
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor={`${id}-pocket`}>Pocket</Label>
            <NativeSelect
              id={`${id}-pocket`}
              value={pocketId}
              onChange={(event) => setPocketId(event.target.value)}
              disabled={pending}
            >
              <option value="">Unassigned</option>
              {accountPockets.map((pocket) => (
                <option key={pocket.id} value={pocket.id}>
                  {pocket.name}
                  {pocket.ownership === "others" ? " (held for others)" : ""}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`${id}-note`}>Note</Label>
          <Input
            id={`${id}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional"
            maxLength={200}
            disabled={pending}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {mode === "add" ? (
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {pending ? (mode === "add" ? "Adding…" : "Withdrawing…") : actionLabel}
        </Button>
      </div>
    </form>
  );
}

function UpdateValueForm({
  holdingId,
  currentValuePaise,
  today,
  onDone,
  onCancel,
}: {
  holdingId: string;
  currentValuePaise: number;
  today: string;
  onDone: (message?: string) => void;
  onCancel: () => void;
}) {
  const id = React.useId();
  const [date, setDate] = React.useState(today);
  const [value, setValue] = React.useState(paiseToInput(currentValuePaise));
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valuePaise = parseAmountToPaise(value);
    if (valuePaise === null || valuePaise < 0) {
      setError("Enter a valid value.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await upsertValuationAction({
      holdingId,
      date,
      valuePaise,
      note: note.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.message);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-date`}>Date</Label>
          <Input
            id={`${id}-date`}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-value`}>Value (₹)</Label>
          <MoneyInput
            id={`${id}-value`}
            value={value}
            onChange={setValue}
            placeholder="0"
            required
            autoFocus
            disabled={pending}
          />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`${id}-note`}>Note</Label>
          <Input
            id={`${id}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional"
            maxLength={200}
            disabled={pending}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Saving…" : "Save value"}
        </Button>
      </div>
    </form>
  );
}

export function HoldingDetail({
  holding,
  valuations,
  transfers,
  accounts,
  pockets,
  customTypes,
  today,
  timeline,
}: {
  holding: HoldingItem;
  valuations: ValuationItem[];
  transfers: HoldingTransferItem[];
  accounts: AccountOption[];
  pockets: PocketOption[];
  customTypes: string[];
  today: string;
  timeline: HoldingTimelinePoint[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [addOpen, setAddOpen] = React.useState(false);
  const [withdrawOpen, setWithdrawOpen] = React.useState(false);
  const [valueOpen, setValueOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [transferLimit, setTransferLimit] = React.useState(12);
  const [deletingValuationId, setDeletingValuationId] = React.useState<string | null>(null);
  const [archivePending, setArchivePending] = React.useState(false);
  const [deletePending, setDeletePending] = React.useState(false);

  const gainTone =
    holding.gainPaise > 0 ? "text-success" : holding.gainPaise < 0 ? "text-danger" : "text-text";
  const gainPctText =
    holding.gainPct == null
      ? "—"
      : holding.gainPct === 0
        ? "0%"
        : `${holding.gainPct > 0 ? "+" : ""}${formatPercent(holding.gainPct)}`;
  const stale = isValuationStale(holding.lastValuationDate, today);

  async function handleArchive() {
    setArchivePending(true);
    const result = await setHoldingArchivedAction(holding.id, !holding.archived);
    setArchivePending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? (holding.archived ? "Restored." : "Archived."));
    router.refresh();
  }

  async function handleDelete() {
    setDeletePending(true);
    const result = await deleteHoldingAction(holding.id);
    setDeletePending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirmDelete(false);
    toast.success("Investment deleted");
    router.push("/finance/investments");
  }

  async function handleDeleteValuation(valuationId: string) {
    setDeletingValuationId(valuationId);
    const result = await deleteValuationAction(valuationId, holding.id);
    setDeletingValuationId(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Valuation removed");
    router.refresh();
  }

  return (
    <div>
      {holding.archived ? (
        <div className="mb-4">
          <Badge>Archived</Badge>
        </div>
      ) : null}

      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[560px]:grid-cols-3">
        <StatTile
          label="Value"
          value={<ResponsiveMoney paise={holding.valuePaise} />}
          hint={
            stale
              ? `${valuationUpdatedLabel(holding.lastValuationDate)} · Update value`
              : valuationUpdatedLabel(holding.lastValuationDate)
          }
        />
        <StatTile
          label="Invested"
          value={<ResponsiveMoney paise={holding.investedPaise} />}
          hint={holding.startDate ? `Started ${formatDate(holding.startDate)}` : undefined}
        />
        <StatTile
          label="Gain / loss"
          value={<span className={gainTone}>{formatINR(holding.gainPaise, { signed: true })}</span>}
          delta={gainPctText}
          deltaTone={
            holding.gainPaise > 0 ? "positive" : holding.gainPaise < 0 ? "negative" : "muted"
          }
        />
      </div>

      <div className="mb-8 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" className="h-11 md:h-8" onClick={() => setAddOpen(true)}>
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Add money
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 md:h-8"
          onClick={() => setWithdrawOpen(true)}
        >
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Withdraw
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 md:h-8"
          onClick={() => setValueOpen(true)}
        >
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Update value
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="More actions"
              className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-bg text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-8 md:w-8"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem disabled={archivePending} onSelect={() => void handleArchive()}>
              {holding.archived ? (
                <ArchiveRestore className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              {holding.archived ? "Restore" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuItem className="text-danger" onSelect={() => setConfirmDelete(true)}>
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Delete investment
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ResponsiveSheet
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${holding.name}?`}
        description="Its values and contributions are removed."
      >
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-11 md:h-9"
            onClick={() => setConfirmDelete(false)}
            disabled={deletePending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-11 md:h-9"
            onClick={() => void handleDelete()}
            disabled={deletePending}
          >
            {deletePending ? "Deleting…" : "Delete investment"}
          </Button>
        </div>
      </ResponsiveSheet>

      <Section title="Value over time" description="Hand-entered values plus contributions.">
        <HoldingValueChart points={timeline} />
      </Section>

      <Section
        title="Contributions"
        description="Money moved in and out."
        action={
          <Link
            href="/finance/recurring"
            className="inline-flex min-h-11 items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text md:min-h-0"
          >
            Set up a SIP
          </Link>
        }
      >
        {transfers.length === 0 ? (
          <EmptyState title="No contributions yet." />
        ) : (
          <>
            <ul className="divide-y divide-border/70 border-t border-border">
              {transfers.slice(0, transferLimit).map((transfer) => {
                const isIn = transfer.toHoldingId === holding.id;
                return (
                  <li key={transfer.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-[13px] text-text">
                        <span className="truncate">{transferCopy(transfer, holding.id)}</span>
                        {transfer.recurringId ? <Badge>SIP</Badge> : null}
                      </p>
                      <p className="text-[12px] text-text-muted">
                        {[formatDate(transfer.date), transfer.note].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[13px] font-medium tabular-nums ${
                        isIn ? "text-success" : "text-text"
                      }`}
                    >
                      {isIn ? "+" : "−"}
                      {formatINR(transfer.amountPaise)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <ShowMore
              shown={Math.min(transferLimit, transfers.length)}
              total={transfers.length}
              step={12}
              onShowMore={() => setTransferLimit((value) => value + 12)}
            />
          </>
        )}
      </Section>

      <Section title="Value history" description="Snapshots you entered.">
        {valuations.length === 0 ? (
          <EmptyState title="No values recorded yet." />
        ) : (
          <ul className="divide-y divide-border/70 border-t border-border">
            {valuations.map((valuation) => (
              <li key={valuation.id} className="flex items-center justify-between gap-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] tabular-nums text-text">
                    {formatINR(valuation.valuePaise)}
                  </p>
                  <p className="truncate text-[12px] text-text-muted">
                    {[formatDate(valuation.date), valuation.note].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Delete valuation from ${formatDate(valuation.date)}`}
                  onClick={() => void handleDeleteValuation(valuation.id)}
                  disabled={deletingValuationId === valuation.id}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger disabled:opacity-50 md:h-8 md:w-8"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <ResponsiveSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add money"
        description="Move money into this investment."
      >
        {addOpen ? (
          <TransferForm
            mode="add"
            holdingId={holding.id}
            today={today}
            accounts={accounts}
            pockets={pockets}
            onCancel={() => setAddOpen(false)}
            onDone={(message) => {
              setAddOpen(false);
              router.refresh();
              toast.success(message ?? "Money added");
            }}
          />
        ) : null}
      </ResponsiveSheet>

      <ResponsiveSheet
        open={withdrawOpen}
        onOpenChange={setWithdrawOpen}
        title="Withdraw"
        description="Move money out to an account."
      >
        {withdrawOpen ? (
          <TransferForm
            mode="withdraw"
            holdingId={holding.id}
            today={today}
            accounts={accounts}
            pockets={pockets}
            onCancel={() => setWithdrawOpen(false)}
            onDone={(message) => {
              setWithdrawOpen(false);
              router.refresh();
              toast.success(message ?? "Money withdrawn");
            }}
          />
        ) : null}
      </ResponsiveSheet>

      <ResponsiveSheet
        open={valueOpen}
        onOpenChange={setValueOpen}
        title="Update value"
        description="Enter the latest value you see."
      >
        {valueOpen ? (
          <UpdateValueForm
            holdingId={holding.id}
            currentValuePaise={holding.valuePaise}
            today={today}
            onCancel={() => setValueOpen(false)}
            onDone={(message) => {
              setValueOpen(false);
              router.refresh();
              toast.success(message ?? "Value updated");
            }}
          />
        ) : null}
      </ResponsiveSheet>

      <ResponsiveSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit investment"
        description="Name, type and details."
      >
        {editOpen ? (
          <HoldingForm
            mode="edit"
            initial={{
              name: holding.name,
              type: holding.type,
              platform: holding.platform,
              startDate: holding.startDate,
              note: holding.note,
            }}
            customTypes={customTypes}
            submitLabel="Save"
            pendingLabel="Saving…"
            onCancel={() => setEditOpen(false)}
            onSubmit={(values) =>
              updateHoldingAction(holding.id, {
                name: values.name,
                type: values.type,
                platform: values.platform,
                startDate: values.startDate,
                note: values.note,
              })
            }
            onDone={(message) => {
              setEditOpen(false);
              router.refresh();
              toast.success(message ?? "Saved.");
            }}
          />
        ) : null}
      </ResponsiveSheet>
    </div>
  );
}
