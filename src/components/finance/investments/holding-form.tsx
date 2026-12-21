"use client";

import * as React from "react";
import { Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INVESTMENT_TYPES, investmentTypeLabel } from "@/lib/investments";
import { MoneyInput } from "@/components/finance/money-input";
import { parseAmountToPaise } from "@/components/finance/utils";

const CUSTOM_VALUE = "__custom__";

export type HoldingFormValues = {
  name: string;
  type: string;
  platform: string | null;
  startDate: string | null;
  note: string | null;
  alreadyInvestedPaise?: number;
  currentValuePaise?: number | null;
};

type HoldingFormProps = {
  mode: "create" | "edit";
  initial?: {
    name?: string;
    type?: string;
    platform?: string | null;
    startDate?: string | null;
    note?: string | null;
    alreadyInvested?: string;
    currentValue?: string;
  };
  customTypes: string[];
  submitLabel: string;
  pendingLabel: string;
  onSubmit: (
    values: HoldingFormValues,
  ) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>;
  onDone: (message?: string) => void;
  onCancel?: () => void;
};

function initialType(value: string | undefined): { choice: string; custom: string } {
  if (!value) return { choice: INVESTMENT_TYPES[0].value, custom: "" };
  if (INVESTMENT_TYPES.some((item) => item.value === value)) return { choice: value, custom: "" };
  return { choice: CUSTOM_VALUE, custom: value };
}

export function HoldingForm({
  mode,
  initial,
  customTypes,
  submitLabel,
  pendingLabel,
  onSubmit,
  onDone,
  onCancel,
}: HoldingFormProps) {
  const id = React.useId();
  const initialSelection = initialType(initial?.type);
  const [name, setName] = React.useState(initial?.name ?? "");
  const [typeChoice, setTypeChoice] = React.useState(initialSelection.choice);
  const [customType, setCustomType] = React.useState(initialSelection.custom);
  const [platform, setPlatform] = React.useState(initial?.platform ?? "");
  const [startDate, setStartDate] = React.useState(initial?.startDate ?? "");
  const [note, setNote] = React.useState(initial?.note ?? "");
  const [alreadyInvested, setAlreadyInvested] = React.useState(initial?.alreadyInvested ?? "");
  const [currentValue, setCurrentValue] = React.useState(initial?.currentValue ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    const type = typeChoice === CUSTOM_VALUE ? customType.trim() : typeChoice;
    if (!type) {
      setError("Enter a custom type.");
      return;
    }
    let alreadyInvestedPaise: number | undefined;
    if (mode === "create" && alreadyInvested.trim()) {
      const parsed = parseAmountToPaise(alreadyInvested);
      if (parsed === null || parsed < 0) {
        setError("Enter a valid already invested amount.");
        return;
      }
      alreadyInvestedPaise = parsed;
    }
    let currentValuePaise: number | null | undefined;
    if (mode === "create" && currentValue.trim()) {
      const parsed = parseAmountToPaise(currentValue);
      if (parsed === null || parsed < 0) {
        setError("Enter a valid current value.");
        return;
      }
      currentValuePaise = parsed;
    }

    setPending(true);
    setError(null);
    const result = await onSubmit({
      name: name.trim(),
      type,
      platform: platform.trim() || null,
      startDate: startDate || null,
      note: note.trim() || null,
      ...(mode === "create" ? { alreadyInvestedPaise, currentValuePaise } : {}),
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
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Nifty 50 index fund"
            maxLength={80}
            required
            disabled={pending}
          />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`${id}-type`}>Type</Label>
          <NativeSelect
            id={`${id}-type`}
            value={typeChoice}
            onChange={(event) => setTypeChoice(event.target.value)}
            disabled={pending}
          >
            {INVESTMENT_TYPES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
            {customTypes.map((type) => (
              <option key={type} value={type}>
                {investmentTypeLabel(type)}
              </option>
            ))}
            <option value={CUSTOM_VALUE}>Custom…</option>
          </NativeSelect>
        </div>
        {typeChoice === CUSTOM_VALUE ? (
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor={`${id}-custom-type`}>Custom type</Label>
            <Input
              id={`${id}-custom-type`}
              value={customType}
              onChange={(event) => setCustomType(event.target.value)}
              placeholder="e.g. P2P lending, Collectibles"
              maxLength={40}
              required
              disabled={pending}
            />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-platform`}>Platform</Label>
          <Input
            id={`${id}-platform`}
            value={platform}
            onChange={(event) => setPlatform(event.target.value)}
            placeholder="Optional"
            maxLength={80}
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-start`}>Start date</Label>
          <Input
            id={`${id}-start`}
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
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
            maxLength={240}
            disabled={pending}
          />
        </div>
        {mode === "create" ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-invested`}>Already invested (₹)</Label>
              <MoneyInput
                id={`${id}-invested`}
                value={alreadyInvested}
                onChange={setAlreadyInvested}
                placeholder="0"
                disabled={pending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-value`}>Current value (₹)</Label>
              <MoneyInput
                id={`${id}-value`}
                value={currentValue}
                onChange={setCurrentValue}
                placeholder="0"
                disabled={pending}
              />
            </div>
            <p className="col-span-2 text-[12px] leading-snug text-text-muted">
              Optional. Use these for investments you already hold.
            </p>
          </>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2 pt-1">
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={pending}>
          {mode === "create" ? (
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {pending ? pendingLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}
