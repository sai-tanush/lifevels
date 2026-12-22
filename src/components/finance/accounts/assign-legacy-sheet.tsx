"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { assignLegacyTransactionsAction } from "@/app/(lifeos)/finance/actions";
import type { AccountOption } from "../types";
import { ACCOUNT_TYPE_OPTIONS } from "./account-utils";
import { legacyLabelTitle, suggestAccountType, type LegacyLabelCount } from "./legacy";

type Choice = {
  mode: "skip" | "account" | "new";
  accountId: string;
  newName: string;
  newType: (typeof ACCOUNT_TYPE_OPTIONS)[number]["value"];
};

function initialChoice(label: string, accounts: AccountOption[]): Choice {
  if (accounts.length > 0) {
    return { mode: "skip", accountId: "", newName: "", newType: "savings" };
  }
  return {
    mode: "new",
    accountId: "",
    newName: legacyLabelTitle(label),
    newType: suggestAccountType(label),
  };
}

export function AssignLegacySheet({
  open,
  onOpenChange,
  labels,
  accounts,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: LegacyLabelCount[];
  accounts: AccountOption[];
  onDone: (message: string) => void;
}) {
  const uid = React.useId();
  const [choices, setChoices] = React.useState<Record<string, Choice>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setChoices(
      Object.fromEntries(labels.map((row) => [row.label, initialChoice(row.label, accounts)])),
    );
  }, [open, labels, accounts]);

  function updateChoice(label: string, patch: Partial<Choice>) {
    setChoices((prev) => {
      const current = prev[label] ?? initialChoice(label, accounts);
      return { ...prev, [label]: { ...current, ...patch } };
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries: Array<{
      label: string;
      accountId: string | null;
      newAccountName: string | null;
    }> = [];
    for (const row of labels) {
      const choice = choices[row.label] ?? initialChoice(row.label, accounts);
      if (choice.mode === "skip") continue;
      if (choice.mode === "account") {
        if (choice.accountId) {
          entries.push({ label: row.label, accountId: choice.accountId, newAccountName: null });
        }
        continue;
      }
      const newName = choice.newName.trim();
      if (newName) {
        entries.push({ label: row.label, accountId: null, newAccountName: newName });
      }
    }
    if (entries.length === 0) {
      setError("Choose an account for at least one label.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await assignLegacyTransactionsAction(entries);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(result.message ?? "Transactions assigned.");
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Assign transactions"
      description="Map old labels to accounts."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ul className="divide-y divide-border border-y border-border">
          {labels.map((row, index) => {
            const choice = choices[row.label] ?? initialChoice(row.label, accounts);
            const title = legacyLabelTitle(row.label);
            const fieldId = `${uid}-${index}`;
            return (
              <li key={row.label || "none"} className="space-y-2 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-[14px] text-text">{title}</span>
                  <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                    {row.count} transaction{row.count === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="space-y-1">
                    <Label htmlFor={`${fieldId}-target`} className="sr-only">
                      Target for {title}
                    </Label>
                    <NativeSelect
                      id={`${fieldId}-target`}
                      aria-label={`Account for ${title}`}
                      value={choice.mode === "account" ? choice.accountId : choice.mode}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === "skip") updateChoice(row.label, { mode: "skip" });
                        else if (value === "new") {
                          updateChoice(row.label, {
                            mode: "new",
                            newName: choice.newName || legacyLabelTitle(row.label),
                            newType: suggestAccountType(row.label),
                          });
                        } else updateChoice(row.label, { mode: "account", accountId: value });
                      }}
                      disabled={pending}
                    >
                      {accounts.length > 0
                        ? accounts.map((account) => (
                            <option key={account.id} value={account.id}>
                              {account.name}
                            </option>
                          ))
                        : null}
                      <option value="new">Create new account…</option>
                      <option value="skip">Skip</option>
                    </NativeSelect>
                  </div>
                  {choice.mode === "new" ? (
                    <div className="grid grid-cols-[minmax(0,1fr)_118px] gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`${fieldId}-name`} className="sr-only">
                          New account name for {title}
                        </Label>
                        <Input
                          id={`${fieldId}-name`}
                          value={choice.newName}
                          onChange={(event) =>
                            updateChoice(row.label, { newName: event.target.value })
                          }
                          placeholder="Account name"
                          maxLength={60}
                          disabled={pending}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`${fieldId}-type`} className="sr-only">
                          New account type for {title}
                        </Label>
                        <NativeSelect
                          id={`${fieldId}-type`}
                          value={choice.newType}
                          onChange={(event) =>
                            updateChoice(row.label, {
                              newType: event.target.value as Choice["newType"],
                            })
                          }
                          disabled={pending}
                        >
                          {ACCOUNT_TYPE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </NativeSelect>
                      </div>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {error ? (
            <span role="alert" className="mr-auto text-[12px] text-danger">
              {error}
            </span>
          ) : null}
          <Button type="submit" size="sm" className="h-11 lg:h-9" disabled={pending}>
            {pending ? "Assigning…" : "Assign"}
          </Button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
