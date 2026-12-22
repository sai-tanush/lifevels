"use client";

import * as React from "react";
import Link from "next/link";
import { NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { areaColorVar } from "@/lib/area-colors";
import type { AccountOption } from "../types";

export function AccountPicker({
  accounts,
  accountId,
  pocketId,
  onChange,
  disabled = false,
  allowNone = false,
  showEmptyLink = true,
}: {
  accounts: AccountOption[];
  accountId: string | null;
  pocketId: string | null;
  onChange: (next: { accountId: string | null; pocketId: string | null }) => void;
  disabled?: boolean;
  allowNone?: boolean;
  showEmptyLink?: boolean;
}) {
  const uid = React.useId();
  const selectId = `${uid}-account`;
  const partId = `${uid}-part`;
  const activeAccounts = accounts.filter((account) => !account.archived);
  const selectedAccount = activeAccounts.find((account) => account.id === accountId);
  const pockets = (selectedAccount?.pockets ?? []).filter((pocket) => !pocket.archived);
  const validPocketId =
    pocketId && pockets.some((pocket) => pocket.id === pocketId) ? pocketId : "";

  if (activeAccounts.length === 0) {
    return showEmptyLink ? (
      <p className="text-[12px] text-text-muted">
        No accounts yet.{" "}
        <Link
          href="/finance/accounts"
          className="font-medium text-accent-text underline-offset-4 hover:underline"
        >
          Add an account
        </Link>
      </p>
    ) : null;
  }

  const usePills = activeAccounts.length <= 5;
  const pillClass =
    "inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-[13px] transition-colors duration-150 ease-out lg:min-h-8 disabled:opacity-50";

  return (
    <div className="min-w-0 space-y-3">
      {usePills ? (
        <div className="space-y-1.5">
          <span className="block text-[12px] font-medium text-text-muted">Account</span>
          <div role="group" aria-label="Account" className="flex flex-wrap gap-1.5">
            {allowNone ? (
              <button
                type="button"
                aria-pressed={!accountId}
                onClick={() => onChange({ accountId: null, pocketId: null })}
                disabled={disabled}
                className={
                  !accountId
                    ? `${pillClass} border-accent bg-accent/5 font-medium text-text`
                    : `${pillClass} border-border text-text-muted hover:bg-bg-subtle hover:text-text`
                }
              >
                None
              </button>
            ) : null}
            {activeAccounts.map((account) => {
              const selected = account.id === accountId;
              return (
                <button
                  key={account.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange({ accountId: account.id, pocketId: null })}
                  disabled={disabled}
                  className={
                    selected
                      ? `${pillClass} border-accent bg-accent/5 font-medium text-text`
                      : `${pillClass} border-border text-text-muted hover:bg-bg-subtle hover:text-text`
                  }
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: areaColorVar(account.color) }}
                    aria-hidden="true"
                  />
                  {account.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={selectId}>Account</Label>
          <NativeSelect
            id={selectId}
            value={accountId ?? ""}
            onChange={(event) =>
              onChange({ accountId: event.target.value || null, pocketId: null })
            }
            disabled={disabled}
          >
            {allowNone ? <option value="">None</option> : null}
            {activeAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}

      {pockets.length > 0 ? (
        <div className="space-y-1.5">
          <Label htmlFor={partId}>Part</Label>
          <NativeSelect
            id={partId}
            value={validPocketId}
            onChange={(event) =>
              onChange({
                accountId,
                pocketId: event.target.value || null,
              })
            }
            disabled={disabled}
          >
            <option value="">Unassigned</option>
            {pockets.map((pocket) => (
              <option key={pocket.id} value={pocket.id}>
                {pocket.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
    </div>
  );
}
