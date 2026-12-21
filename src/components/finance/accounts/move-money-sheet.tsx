"use client";

import * as React from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { createTransferAction } from "@/app/(lifeos)/finance/actions";
import type { AccountView, PocketView } from "../types";
import { MoneyInput } from "../money-input";
import { parseAmountToPaise } from "../utils";

type DestinationOption = { value: string; label: string; group: string };

export function MoveMoneySheet({
  open,
  onOpenChange,
  account,
  pockets,
  otherAccounts,
  today,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: AccountView;
  pockets: PocketView[];
  otherAccounts: AccountView[];
  today: string;
  onDone: (message: string) => void;
}) {
  const uid = React.useId();
  const ids = {
    from: `${uid}-from`,
    to: `${uid}-to`,
    amount: `${uid}-amount`,
    date: `${uid}-date`,
    note: `${uid}-note`,
  };
  const activePockets = pockets.filter((pocket) => !pocket.archived);
  const destinations: DestinationOption[] = [
    { value: "unassigned", label: "Unassigned", group: account.name },
    ...activePockets.map((pocket) => ({
      value: `pocket:${pocket.id}`,
      label: pocket.name,
      group: account.name,
    })),
    ...otherAccounts.map((other) => ({
      value: `account:${other.id}`,
      label: other.name,
      group: "Other accounts",
    })),
  ];
  const defaultTo =
    otherAccounts.length > 0
      ? `account:${otherAccounts[0].id}`
      : activePockets.length > 0
        ? `pocket:${activePockets[0].id}`
        : "unassigned";

  const [fromValue, setFromValue] = React.useState("");
  const [toValue, setToValue] = React.useState(defaultTo);
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(today);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setFromValue("");
    setToValue(defaultTo);
    setAmount("");
    setDate(today);
    setNote("");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, today, account.id]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPaise = parseAmountToPaise(amount, true);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter an amount above zero.");
      return;
    }
    let toAccountId: string | null = account.id;
    let toPocketId: string | null = null;
    if (toValue.startsWith("account:")) {
      toAccountId = toValue.slice("account:".length);
    } else if (toValue.startsWith("pocket:")) {
      toPocketId = toValue.slice("pocket:".length);
    } else if (toValue !== "unassigned") {
      setError("Choose where the money goes.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await createTransferAction({
      date,
      amountPaise,
      fromAccountId: account.id,
      fromPocketId: fromValue || null,
      fromHoldingId: null,
      toAccountId,
      toPocketId,
      toHoldingId: null,
      note: note.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.message ?? "Money moved.");
  }

  const groups = ["Other accounts", account.name];

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Move money"
      description={`From ${account.name}.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={ids.from}>From</Label>
            <NativeSelect
              id={ids.from}
              value={fromValue}
              onChange={(event) => setFromValue(event.target.value)}
              disabled={pending}
            >
              <option value="">This account</option>
              {activePockets.map((pocket) => (
                <option key={pocket.id} value={pocket.id}>
                  {pocket.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.to}>To</Label>
            <NativeSelect
              id={ids.to}
              value={toValue}
              onChange={(event) => setToValue(event.target.value)}
              disabled={pending}
            >
              {groups.map((group) => {
                const options = destinations.filter((option) => option.group === group);
                if (options.length === 0) return null;
                return (
                  <optgroup key={group} label={group === "Other accounts" ? group : account.name}>
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </NativeSelect>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={ids.amount}>Amount (₹)</Label>
            <MoneyInput
              id={ids.amount}
              allowMath
              value={amount}
              onChange={(next) => setAmount(next)}
              placeholder="0"
              required
              disabled={pending}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.date}>Date</Label>
            <Input
              id={ids.date}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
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
          <Button type="submit" size="sm" className="h-11 md:h-9" disabled={pending}>
            <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {pending ? "Moving…" : "Move money"}
          </Button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
