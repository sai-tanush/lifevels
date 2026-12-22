import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Landmark } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { FinanceNav } from "@/components/finance/finance-nav";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { AccountActivity } from "@/components/finance/accounts/account-activity";
import { AccountHeaderActions } from "@/components/finance/accounts/account-header-actions";
import { PocketsSection } from "@/components/finance/accounts/pockets-section";
import { mergeAccountActivity } from "@/components/finance/accounts/activity";
import {
  accountBalanceLabel,
  accountTypeLabel,
} from "@/components/finance/accounts/account-utils";
import {
  getAccountBalance,
  listAccounts,
  listPockets,
  listTransfers,
} from "@/server/services/accounts";
import { listHoldings } from "@/server/services/investments";
import { listTransactions } from "@/server/services/finance";
import { getAppSettings } from "@/server/settings";
import { todayISO } from "@/lib/dates";
import { toAccountBalanceView, toAccountView } from "../queries";

export const metadata: Metadata = { title: "Account · Finance" };

export default async function FinanceAccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const balance = await getAccountBalance(id);
  if (!balance) notFound();
  const view = toAccountBalanceView(balance);
  const { account } = view;

  const [accountRows, pocketRows, holdingRows, transactionRows, transferRows] = await Promise.all([
    listAccounts({ includeArchived: true }),
    listPockets({ includeArchived: true }),
    listHoldings({ includeArchived: true }),
    listTransactions({ accountId: id, limit: 500 }),
    listTransfers({ accountId: id, limit: 500 }),
  ]);

  const activity = mergeAccountActivity({
    accountId: id,
    transactions: transactionRows.map((row) => ({
      id: row.id,
      date: row.date,
      amountPaise: row.amountPaise,
      type: row.type,
      categoryName: row.categoryName,
      categoryColor: row.categoryColor,
      categoryIcon: row.categoryIcon,
      accountId: row.accountId,
      pocketId: row.pocketId,
      note: row.note,
      createdAt: row.createdAt,
    })),
    transfers: transferRows,
    accountNames: new Map(accountRows.map((row) => [row.id, row.name])),
    pocketNames: new Map(pocketRows.map((row) => [row.id, row.name])),
    holdingNames: new Map(holdingRows.map((row) => [row.id, row.name])),
  });

  const otherAccounts = accountRows
    .filter((row) => row.id !== id && !row.archived)
    .map(toAccountView);
  const pocketViews = view.pockets.map((item) => item.pocket);

  return (
    <Page>
      <Link
        href="/finance/accounts"
        className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:text-text lg:min-h-8"
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        Accounts
      </Link>
      <PageHeader
        icon={Landmark}
        title={account.name}
        description={[
          account.institution,
          accountTypeLabel(account.type),
          account.last4 ? `ending ${account.last4}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <AccountHeaderActions
            account={account}
            pockets={pocketViews}
            otherAccounts={otherAccounts}
            today={today}
          />
        }
      />
      <FinanceNav />

      <section className="mb-8" aria-label="Balance">
        <p className="text-[12px] text-text-muted">Balance</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p
            data-balance
            className="text-[30px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-text"
          >
            {accountBalanceLabel(view.balancePaise)}
          </p>
          {account.archived ? <Badge>Archived</Badge> : null}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 @min-[520px]:grid-cols-3">
          <div data-stat="yours">
            <StatTile
              compact
              label="Yours"
              value={<ResponsiveMoney paise={view.minePaise} />}
            />
          </div>
          <div data-stat="held-for-others">
            <StatTile
              compact
              label="Held for others"
              value={<ResponsiveMoney paise={view.othersPaise} />}
            />
          </div>
          {account.type === "credit_card" || view.liabilityPaise > 0 ? (
            <div data-stat="card-dues">
              <StatTile
                compact
                label="Card dues"
                value={<ResponsiveMoney paise={view.liabilityPaise} />}
              />
            </div>
          ) : null}
        </div>
        {account.note ? (
          <p className="mt-4 text-[13px] leading-relaxed text-text-muted">{account.note}</p>
        ) : null}
      </section>

      <p className="mb-6 max-w-[680px] text-[13px] leading-relaxed text-text-muted">
        Parts split an account&apos;s money, e.g. money held for friends.
      </p>

      <PocketsSection
        accountId={account.id}
        pockets={view.pockets}
        unassignedPaise={view.unassignedPaise}
      />

      <Section title="Activity" description="Transactions and transfers, newest first.">
        <AccountActivity items={activity} today={today} />
      </Section>
    </Page>
  );
}
