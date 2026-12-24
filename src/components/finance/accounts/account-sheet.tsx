"use client";

import * as React from "react";
import { Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { AREA_COLORS, areaColorVar, type AreaColor } from "@/lib/area-colors";
import {
  createAccountAction,
  updateAccountAction,
} from "@/app/(lifeos)/finance/actions";
import type { AccountType } from "../types";
import { parseAmount } from "@/lib/money";
import { MoneyInput } from "../money-input";
import { paiseToInput } from "../utils";
import { ACCOUNT_TYPE_OPTIONS } from "./account-utils";

export type AccountFormData = {
  id: string;
  name: string;
  type: AccountType;
  institution: string | null;
  last4: string | null;
  openingBalancePaise: number;
  openingDate: string;
  color: string;
  note: string | null;
};

type FormValues = {
  name: string;
  type: AccountType;
  institution: string;
  last4: string;
  openingBalance: string;
  openingDate: string;
  color: AreaColor;
  note: string;
};

function initialValues(account: AccountFormData | undefined, today: string): FormValues {
  return {
    name: account?.name ?? "",
    type: account?.type ?? "savings",
    institution: account?.institution ?? "",
    last4: account?.last4 ?? "",
    openingBalance: account ? paiseToInput(account.openingBalancePaise) : "",
    openingDate: account?.openingDate ?? today,
    color: (account?.color as AreaColor | undefined) ?? "gray",
    note: account?.note ?? "",
  };
}

export function AccountSheet({
  open,
  onOpenChange,
  account,
  today,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: AccountFormData;
  today: string;
  onDone: (message: string) => void;
}) {
  const uid = React.useId();
  const ids = {
    name: `${uid}-name`,
    type: `${uid}-type`,
    institution: `${uid}-institution`,
    last4: `${uid}-last4`,
    balance: `${uid}-balance`,
    date: `${uid}-date`,
    note: `${uid}-note`,
  };
  const [values, setValues] = React.useState<FormValues>(() => initialValues(account, today));
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setValues(initialValues(account, today));
    setError(null);
  }, [open, account, today]);

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!values.name.trim()) {
      setError("Name is required.");
      return;
    }
    const raw = values.openingBalance.trim();
    let openingBalancePaise = 0;
    if (raw) {
      const parsed = parseAmount(raw, { allowMath: true, allowZero: true, allowNegative: true });
      if (!parsed.ok) {
        setError(parsed.message);
        return;
      }
      openingBalancePaise = parsed.paise;
    }
    const last4 = values.last4.trim();
    if (last4 && !/^\d{4}$/.test(last4)) {
      setError("Use the last 4 digits of the account or card.");
      return;
    }
    const payload = {
      name: values.name.trim(),
      type: values.type,
      institution: values.institution.trim() || null,
      last4: last4 || null,
      openingBalancePaise,
      openingDate: values.openingDate,
      color: values.color,
      note: values.note.trim() || null,
    };
    setPending(true);
    setError(null);
    const result = account
      ? await updateAccountAction(account.id, payload)
      : await createAccountAction(payload);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.message ?? (account ? "Account saved." : "Account added."));
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={account ? "Edit account" : "Add account"}
      description={account ? "Update details and opening balance." : "A bank, card, cash or wallet."}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={ids.name}>Name</Label>
          <Input
            id={ids.name}
            value={values.name}
            onChange={(event) => set("name", event.target.value)}
            placeholder="e.g. HDFC Savings"
            maxLength={60}
            required
            disabled={pending}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={ids.type}>Type</Label>
            <NativeSelect
              id={ids.type}
              value={values.type}
              onChange={(event) => set("type", event.target.value as AccountType)}
              disabled={pending}
            >
              {ACCOUNT_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.institution}>Bank / institution</Label>
            <Input
              id={ids.institution}
              value={values.institution}
              onChange={(event) => set("institution", event.target.value)}
              placeholder="e.g. HDFC Bank"
              maxLength={80}
              disabled={pending}
            />
          </div>
        </div>

        <div className="max-w-[180px] space-y-1.5">
          <Label htmlFor={ids.last4}>Account / card ending</Label>
          <Input
            id={ids.last4}
            value={values.last4}
            onChange={(event) => set("last4", event.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="e.g. 4321"
            inputMode="numeric"
            maxLength={4}
            disabled={pending}
          />
          <p className="text-[12px] text-text-muted">Last 4 digits, for spotting transfers.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={ids.balance}>Opening balance (₹)</Label>
            <MoneyInput
              id={ids.balance}
              allowMath
              value={values.openingBalance}
              onChange={(next) => set("openingBalance", next)}
              placeholder="0"
              disabled={pending}
            />
            <p className="text-[12px] text-text-muted">Use a minus for cards.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.date}>Balance as of</Label>
            <Input
              id={ids.date}
              type="date"
              value={values.openingDate}
              onChange={(event) => set("openingDate", event.target.value)}
              required
              disabled={pending}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-[12px] font-medium text-text-muted" id={`${uid}-color-label`}>
            Colour
          </span>
          <div
            role="group"
            aria-labelledby={`${uid}-color-label`}
            className="flex flex-wrap gap-1.5"
          >
            {(Object.keys(AREA_COLORS) as AreaColor[]).map((name) => {
              const selected = values.color === name;
              return (
                <button
                  key={name}
                  type="button"
                  aria-label={AREA_COLORS[name].label}
                  aria-pressed={selected}
                  onClick={() => set("color", name)}
                  className={
                    selected
                      ? "flex h-11 w-11 items-center justify-center rounded-md border-2 border-accent lg:h-8 lg:w-8"
                      : "flex h-11 w-11 items-center justify-center rounded-md border border-border lg:h-8 lg:w-8"
                  }
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: areaColorVar(name) }}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={ids.note}>Note</Label>
          <Input
            id={ids.note}
            value={values.note}
            onChange={(event) => set("note", event.target.value)}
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
            {account ? (
              <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            {pending ? "Saving…" : account ? "Save" : "Add account"}
          </Button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
