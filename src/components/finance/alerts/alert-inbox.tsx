"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Mail, Pencil, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { useToast } from "@/components/lifeos/toast";
import { formatDayMonth } from "@/lib/dates";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { FinType } from "@/components/finance/types";
import type { AlertListItem } from "@/server/services/alerts/inbox";
import {
  acceptAlertAction,
  acceptAllAlertsAction,
  createAlertRuleAction,
  ignoreAlertAction,
  saveAutoAcceptAction,
  updateAlertAction,
} from "@/app/(lifeos)/finance/alerts/actions";

export type AlertAccountOption = {
  id: string;
  name: string;
  type: string;
  last4: string | null;
};

export type AlertCategoryOption = {
  id: string;
  name: string;
  type: FinType;
  icon: string;
  color: string;
};

const DATE_TIME = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatReceived(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return DATE_TIME.format(date);
}

function categoryOptionsFor(
  categories: AlertCategoryOption[],
  type: FinType | null,
  currentId: string | null,
): AlertCategoryOption[] {
  if (!type) return categories;
  return categories.filter((category) => category.type === type || category.id === currentId);
}

function accountLabel(account: AlertAccountOption): string {
  return account.last4 ? `${account.name} · ending ${account.last4}` : account.name;
}

function bankLabel(bank: string | null): string {
  if (!bank) return "Bank alert";
  if (bank === "generic") return "Bank alert";
  return bank.toUpperCase();
}

export function AlertInbox({
  alerts,
  accounts,
  categories,
  senders,
  autoAcceptSenders,
  connected,
  needsReconnect,
}: {
  alerts: AlertListItem[];
  accounts: AlertAccountOption[];
  categories: AlertCategoryOption[];
  senders: string[];
  autoAcceptSenders: string[];
  connected: boolean;
  needsReconnect: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = React.useState<AlertListItem[]>(alerts);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [bulkPending, setBulkPending] = React.useState(false);
  const [editing, setEditing] = React.useState<AlertListItem | null>(null);
  const [editError, setEditError] = React.useState<string | null>(null);
  const [editPending, setEditPending] = React.useState(false);
  const [editDate, setEditDate] = React.useState("");
  const [editType, setEditType] = React.useState<FinType>("expense");
  const [editAmount, setEditAmount] = React.useState("");
  const [editNarration, setEditNarration] = React.useState("");
  const [editAccountId, setEditAccountId] = React.useState("");
  const [editCategoryId, setEditCategoryId] = React.useState("");
  const [rulePattern, setRulePattern] = React.useState("");
  const [ruleMatch, setRuleMatch] = React.useState<"contains" | "starts_with">("contains");
  const [ruleCategoryId, setRuleCategoryId] = React.useState("");
  const [rulePending, setRulePending] = React.useState(false);

  React.useEffect(() => {
    setRows(alerts);
  }, [alerts]);

  function patchRow(id: string, patch: Partial<AlertListItem>) {
    setRows((previous) => previous.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function openEdit(row: AlertListItem) {
    if (!row.readable) return;
    setEditing(row);
    setEditError(null);
    setEditDate(row.txnDate ?? row.receivedAt.slice(0, 10));
    setEditType(row.type ?? "expense");
    setEditAmount(((row.amountPaise ?? 0) / 100).toFixed(2));
    setEditNarration(row.narration);
    setEditAccountId(row.accountId ?? "");
    setEditCategoryId(row.categoryId ?? "");
    setRulePattern(row.rulePattern);
    setRuleMatch("contains");
    setRuleCategoryId(row.categoryId ?? categories.find((c) => c.type === (row.type ?? "expense"))?.id ?? "");
  }

  async function persistPatch(row: AlertListItem, patch: Partial<AlertListItem>) {
    const next = { ...row, ...patch };
    patchRow(row.id, patch);
    if (!next.readable || next.amountPaise == null || !next.type || !next.txnDate) return;
    setBusyId(row.id);
    try {
      const result = await updateAlertAction(row.id, {
        accountId: next.accountId,
        categoryId: next.categoryId,
        txnDate: next.txnDate,
        amountPaise: next.amountPaise,
        type: next.type,
        narration: next.narration,
      });
      if (!result.ok) {
        patchRow(row.id, row);
        toast.error(result.error);
      } else {
        router.refresh();
      }
    } catch {
      patchRow(row.id, row);
      toast.error("Could not save that alert.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAccept(row: AlertListItem) {
    if (busyId || !row.readable || row.amountPaise == null || !row.type) return;
    if (!row.accountId) {
      toast.error("Choose an account first.");
      return;
    }
    setBusyId(row.id);
    try {
      const result = await acceptAlertAction(row.id, {
        accountId: row.accountId,
        categoryId: row.categoryId,
        txnDate: row.txnDate ?? row.receivedAt.slice(0, 10),
        amountPaise: row.amountPaise,
        type: row.type,
        narration: row.narration,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setRows((previous) => previous.filter((item) => item.id !== row.id));
      toast.success(result.message);
      router.refresh();
    } catch {
      toast.error("Could not accept that alert.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleIgnore(row: AlertListItem) {
    if (busyId) return;
    setBusyId(row.id);
    try {
      const result = await ignoreAlertAction(row.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setRows((previous) => previous.filter((item) => item.id !== row.id));
      toast.success(result.message);
      router.refresh();
    } catch {
      toast.error("Could not ignore that alert.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAcceptAll() {
    if (bulkPending) return;
    setBulkPending(true);
    try {
      const result = await acceptAllAlertsAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      router.refresh();
    } catch {
      toast.error("Could not accept the alerts.");
    } finally {
      setBulkPending(false);
    }
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || editPending) return;
    setEditError(null);
    const amountPaise = parseRupeesToPaise(editAmount);
    if (amountPaise == null || amountPaise <= 0) {
      setEditError("Enter an amount above zero.");
      return;
    }
    if (!editDate || !editNarration.trim()) {
      setEditError("Add a date and narration.");
      return;
    }
    if (!editAccountId) {
      setEditError("Choose an account.");
      return;
    }
    setEditPending(true);
    try {
      const result = await updateAlertAction(editing.id, {
        accountId: editAccountId || null,
        categoryId: editCategoryId || null,
        txnDate: editDate,
        amountPaise,
        type: editType,
        narration: editNarration.trim(),
      });
      if (!result.ok) {
        setEditError(result.error);
        return;
      }
      patchRow(editing.id, {
        accountId: editAccountId || null,
        categoryId: editCategoryId || null,
        txnDate: editDate,
        amountPaise,
        type: editType,
        narration: editNarration.trim(),
      });
      toast.success(result.message);
      setEditing(null);
      router.refresh();
    } catch {
      setEditError("Could not save that alert.");
    } finally {
      setEditPending(false);
    }
  }

  async function handleSaveRule() {
    if (!editing || rulePending) return;
    if (!rulePattern.trim() || !ruleCategoryId) {
      setEditError("Enter a pattern and choose a category for the rule.");
      return;
    }
    setEditError(null);
    setRulePending(true);
    try {
      const result = await createAlertRuleAction({
        alertId: editing.id,
        pattern: rulePattern.trim(),
        match: ruleMatch,
        categoryId: ruleCategoryId,
      });
      if (!result.ok) {
        setEditError(result.error);
        return;
      }
      patchRow(editing.id, { categoryId: ruleCategoryId });
      toast.success(result.message);
      setEditing(null);
      router.refresh();
    } catch {
      setEditError("Could not save that rule.");
    } finally {
      setRulePending(false);
    }
  }

  const editCategories = categoryOptionsFor(categories, editType, editCategoryId || null);

  return (
    <div className="space-y-8">
      <section aria-label="Pending alerts">
        {rows.length === 0 ? (
          <EmptyState
            title="No alerts to review."
            description={
              connected
                ? "New bank alert emails will appear here after the next check."
                : needsReconnect
                  ? "Reconnect Gmail in Settings → Integrations to keep checking for alerts."
                  : "Connect Gmail in Settings → Integrations to start checking for bank alerts."
            }
            icon={Mail}
            action={
              !connected ? (
                <Button asChild variant="outline" size="sm" className="h-11 md:h-9">
                  <Link href="/settings/integrations">Gmail settings</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-text-muted">
                {rows.length} pending alert{rows.length === 1 ? "" : "s"}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 md:h-9"
                onClick={handleAcceptAll}
                disabled={bulkPending || rows.length === 0}
              >
                <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {bulkPending ? "Accepting…" : "Accept all"}
              </Button>
            </div>
            <ul className="divide-y divide-border border-y border-border">
              {rows.map((row) => {
                const options = categoryOptionsFor(categories, row.type, row.categoryId);
                const busy = busyId === row.id;
                return (
                  <li key={row.id} className="py-4">
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge>{bankLabel(row.bank)}</Badge>
                            {row.readable ? (
                              <Badge className={row.type === "income" ? "text-success" : undefined}>
                                {row.type === "income" ? "Credited" : "Debited"}
                              </Badge>
                            ) : (
                              <Badge className="text-warning">Couldn&apos;t read</Badge>
                            )}
                            {row.transfer?.candidate ? (
                              <Badge className="text-accent-text">
                                Transfer
                                {row.transfer.otherAccountName
                                  ? ` → ${row.transfer.otherAccountName}`
                                  : ""}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="break-words text-[14px] font-medium leading-snug text-text">
                            {row.readable ? row.narration : `“${row.narration}”`}
                          </p>
                          <p className="text-[12px] text-text-muted tabular-nums">
                            {row.txnDate ? formatDayMonth(row.txnDate, { year: true }) : "No date"}
                            {" · "}
                            {row.sender || "unknown sender"}
                            {row.reference ? ` · Ref ${row.reference}` : ""}
                            {" · received "}
                            {formatReceived(row.receivedAt)}
                          </p>
                        </div>
                        {row.readable && row.amountPaise != null ? (
                          <div className="shrink-0 text-right">
                            <p
                              className={cn(
                                "text-[16px] font-semibold tabular-nums",
                                row.type === "income" ? "text-success" : "text-text",
                              )}
                            >
                              {row.type === "income" ? "+" : "-"}
                              {formatINR(row.amountPaise, { decimals: true })}
                            </p>
                          </div>
                        ) : null}
                      </div>

                      {row.readable ? (
                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label
                              htmlFor={`alert-account-${row.id}`}
                              className="text-[12px] text-text-muted"
                            >
                              Account
                            </Label>
                            <NativeSelect
                              id={`alert-account-${row.id}`}
                              value={row.accountId ?? ""}
                              disabled={busy}
                              onChange={(event) =>
                                void persistPatch(row, { accountId: event.target.value || null })
                              }
                              aria-label={`Account for ${row.narration.slice(0, 40)}`}
                            >
                              <option value="">Choose account</option>
                              {accounts.map((account) => (
                                <option key={account.id} value={account.id}>
                                  {accountLabel(account)}
                                </option>
                              ))}
                            </NativeSelect>
                          </div>
                          <div className="space-y-1.5">
                            <Label
                              htmlFor={`alert-category-${row.id}`}
                              className="text-[12px] text-text-muted"
                            >
                              Category
                            </Label>
                            <NativeSelect
                              id={`alert-category-${row.id}`}
                              value={row.categoryId ?? ""}
                              disabled={busy}
                              onChange={(event) =>
                                void persistPatch(row, { categoryId: event.target.value || null })
                              }
                              aria-label={`Category for ${row.narration.slice(0, 40)}`}
                            >
                              <option value="">No category</option>
                              {options.map((category) => (
                                <option key={category.id} value={category.id}>
                                  {category.name}
                                </option>
                              ))}
                            </NativeSelect>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[13px] leading-relaxed text-text-muted">
                          This alert couldn&apos;t be read. Ignore it, or check the sender list in
                          Gmail settings.
                        </p>
                      )}

                      {row.readable && row.transfer?.candidate ? (
                        <p className="text-[12px] text-text-muted">
                          Looks like a transfer
                          {row.transfer.otherAccountName
                            ? ` to ${row.transfer.otherAccountName}.`
                            : "."}
                          {row.transfer.reason === "card_bill"
                            ? " Accepting records it as a credit-card bill payment."
                            : row.transfer.reason === "other_account"
                              ? " Accepting records it as a move between your accounts."
                              : " Choosing the other account is needed to make it a transfer; otherwise it is a transaction."}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2">
                        {row.readable ? (
                          <Button
                            type="button"
                            size="sm"
                            className="h-11 md:h-9"
                            onClick={() => void handleAccept(row)}
                            disabled={busy || !row.accountId}
                          >
                            <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            Accept
                          </Button>
                        ) : null}
                        {row.readable ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-11 md:h-9"
                            onClick={() => openEdit(row)}
                            disabled={busy}
                          >
                            <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            Edit
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-11 md:h-9"
                          onClick={() => void handleIgnore(row)}
                          disabled={busy}
                        >
                          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          Ignore
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {senders.length > 0 ? (
        <section
          aria-label="Auto-accept senders"
          className="border-t border-border pt-8"
        >
          <h2 className="mb-1 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
            Auto-accept senders
          </h2>
          <p className="mb-3 max-w-[680px] text-[13px] leading-relaxed text-text-muted">
            Off by default. New alerts from a checked sender are accepted straight away when the
            last 4 digits match an account; everything else waits here for review.
          </p>
          <form
            key={autoAcceptSenders.join("|")}
            action={saveAutoAcceptAction}
            className="max-w-[680px] space-y-3"
          >
            <ul className="divide-y divide-border border-y border-border">
              {senders.map((sender) => (
                <li key={sender}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-[13px] text-text md:min-h-9">
                    <input
                      type="checkbox"
                      name="autoAccept"
                      value={sender}
                      defaultChecked={autoAcceptSenders.includes(sender)}
                      className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    />
                    <span className="min-w-0 flex-1 break-all">{sender}</span>
                  </label>
                </li>
              ))}
            </ul>
            <Button type="submit" size="sm" variant="outline" className="h-11 md:h-9">
              Save auto-accept
            </Button>
          </form>
        </section>
      ) : null}

      <ResponsiveSheet
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title="Edit alert"
        description="Change details before accepting this alert."
      >
        {editing ? (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid gap-4 @min-[520px]:grid-cols-2 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="alert-edit-date">Date</Label>
                <Input
                  id="alert-edit-date"
                  type="date"
                  value={editDate}
                  onChange={(event) => setEditDate(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alert-edit-type">Type</Label>
                <NativeSelect
                  id="alert-edit-type"
                  value={editType}
                  onChange={(event) => {
                    const next = event.target.value as FinType;
                    setEditType(next);
                    const category = categories.find((item) => item.id === editCategoryId);
                    if (category && category.type !== next) setEditCategoryId("");
                  }}
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alert-edit-amount">Amount (₹)</Label>
                <Input
                  id="alert-edit-amount"
                  inputMode="decimal"
                  value={editAmount}
                  onChange={(event) => setEditAmount(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alert-edit-account">Account</Label>
                <NativeSelect
                  id="alert-edit-account"
                  value={editAccountId}
                  onChange={(event) => setEditAccountId(event.target.value)}
                  required
                >
                  <option value="">Choose account</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {accountLabel(account)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="alert-edit-narration">Narration</Label>
              <Input
                id="alert-edit-narration"
                value={editNarration}
                onChange={(event) => setEditNarration(event.target.value)}
                maxLength={500}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="alert-edit-category">Category</Label>
              <NativeSelect
                id="alert-edit-category"
                value={editCategoryId}
                onChange={(event) => setEditCategoryId(event.target.value)}
              >
                <option value="">No category</option>
                {editCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            {editError ? (
              <p role="alert" className="text-[12px] text-danger">
                {editError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" className="h-11 md:h-9" disabled={editPending}>
                {editPending ? "Saving…" : "Save changes"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div>
                <h3 className="text-[14px] font-semibold text-text">Always categorise like this</h3>
                <p className="mt-0.5 text-[12px] leading-relaxed text-text-muted">
                  Saves a categorise rule and applies it to pending alerts that match.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="alert-rule-pattern">Rule pattern</Label>
                  <Input
                    id="alert-rule-pattern"
                    value={rulePattern}
                    maxLength={80}
                    onChange={(event) => setRulePattern(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="alert-rule-match">Rule match</Label>
                  <NativeSelect
                    id="alert-rule-match"
                    value={ruleMatch}
                    onChange={(event) =>
                      setRuleMatch(event.target.value === "starts_with" ? "starts_with" : "contains")
                    }
                  >
                    <option value="contains">Contains</option>
                    <option value="starts_with">Starts with</option>
                  </NativeSelect>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alert-rule-category">Rule category</Label>
                <NativeSelect
                  id="alert-rule-category"
                  value={ruleCategoryId}
                  onChange={(event) => setRuleCategoryId(event.target.value)}
                >
                  <option value="">Choose category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={() => void handleSaveRule()}
                disabled={rulePending}
              >
                {rulePending ? "Saving rule…" : "Always categorise like this"}
              </Button>
            </div>
          </form>
        ) : null}
      </ResponsiveSheet>
    </div>
  );
}
