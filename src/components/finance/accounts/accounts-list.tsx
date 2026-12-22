"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { useToast } from "@/components/lifeos/toast";
import { areaColorVar } from "@/lib/area-colors";
import type { AccountBalanceView, AccountOption } from "../types";
import {
  accountBalanceLabel,
  accountTypeLabel,
  groupAccounts,
} from "./account-utils";
import { PocketBar } from "./pocket-bar";
import { AccountSheet } from "./account-sheet";
import { AssignLegacySheet } from "./assign-legacy-sheet";
import type { LegacyLabelCount } from "./legacy";

function toAccountOptions(rows: AccountBalanceView[]): AccountOption[] {
  return rows.map((row) => ({
    id: row.account.id,
    name: row.account.name,
    type: row.account.type,
    institution: row.account.institution,
    color: row.account.color,
    archived: row.account.archived,
    pockets: row.pockets
      .filter((item) => !item.pocket.archived)
      .map((item) => ({
        id: item.pocket.id,
        name: item.pocket.name,
        ownership: item.pocket.ownership,
        archived: item.pocket.archived,
      })),
  }));
}

function AccountRow({ row, compact = false }: { row: AccountBalanceView; compact?: boolean }) {
  const { account } = row;
  const hasPockets = row.pockets.length > 0;
  return (
    <li>
      <Link
        href={`/finance/accounts/${account.id}`}
        className="flex min-h-14 items-center gap-3 rounded-md px-1 py-3 transition-colors duration-150 ease-out hover:bg-bg-subtle"
      >
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: areaColorVar(account.color) }}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-x-2">
            <span className="truncate text-[14px] text-text">{account.name}</span>
            {account.archived ? (
              <span className="shrink-0 text-[11px] font-medium text-text-muted">Archived</span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[12px] text-text-muted">
            {[account.institution, accountTypeLabel(account.type), account.last4 ? `ending ${account.last4}` : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {hasPockets && !compact ? (
            <PocketBar row={row} className="mt-2 max-w-[260px]" />
          ) : null}
        </div>
        <span className="shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums text-text">
          {accountBalanceLabel(row.balancePaise)}
        </span>
        <ChevronRight
          className="h-4 w-4 shrink-0 text-text-muted"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

export function AccountsList({
  active,
  archived,
  legacyLabels,
  today,
}: {
  active: AccountBalanceView[];
  archived: AccountBalanceView[];
  legacyLabels: LegacyLabelCount[];
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [addOpen, setAddOpen] = React.useState(false);
  const [assignOpen, setAssignOpen] = React.useState(false);

  const legacyTotal = legacyLabels.reduce((sum, row) => sum + row.count, 0);
  const groups = groupAccounts(active.map((row) => row.account));
  const accountOptions = toAccountOptions([...active, ...archived]);

  function handleDone(message: string) {
    setAddOpen(false);
    setAssignOpen(false);
    toast.success(message);
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {legacyTotal > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-bg-subtle px-4 py-3">
          <p className="text-[13px] text-text">
            {legacyTotal} transaction{legacyTotal === 1 ? " has" : "s have"} no account
          </p>
          <Button type="button" variant="outline" size="sm" className="h-11 lg:h-9" onClick={() => setAssignOpen(true)}>
            Assign
          </Button>
        </div>
      ) : null}

      <Section
        title="Accounts"
        description="Balances update as you log activity."
        action={
          active.length > 0 ? (
            <Button type="button" variant="outline" size="sm" className="h-11 lg:h-9" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Add account
            </Button>
          ) : undefined
        }
      >
        {active.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No accounts yet."
            description="Add a bank, card, cash or wallet."
            action={
              <Button type="button" size="sm" className="h-11 lg:h-9" onClick={() => setAddOpen(true)}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Add account
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <div key={group.key}>
                <h3 className="mb-1 text-[12px] font-medium text-text-muted">{group.label}</h3>
                <ul className="divide-y divide-border border-y border-border">
                  {group.accounts.map((account) => {
                    const row = active.find((item) => item.account.id === account.id);
                    return row ? <AccountRow key={row.account.id} row={row} /> : null;
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>

      {archived.length > 0 ? (
        <details className="group border-t border-border pt-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="h-3.5 w-3.5 transition-transform duration-150 ease-out group-open:rotate-90"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Archived ({archived.length})
          </summary>
          <ul className="mt-1 divide-y divide-border border-y border-border">
            {archived.map((row) => (
              <AccountRow key={row.account.id} row={row} compact />
            ))}
          </ul>
        </details>
      ) : null}

      <AccountSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        today={today}
        onDone={handleDone}
      />
      <AssignLegacySheet
        open={assignOpen}
        onOpenChange={setAssignOpen}
        labels={legacyLabels}
        accounts={accountOptions}
        onDone={handleDone}
      />
    </div>
  );
}
