import type { Metadata } from "next";
import { Landmark } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { StatTile } from "@/components/lifeos/stat-tile";
import { FinanceNav } from "@/components/finance/finance-nav";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { AccountsList } from "@/components/finance/accounts/accounts-list";
import { summarizeAccountBalances } from "@/components/finance/accounts/account-utils";
import { getAccountBalances } from "@/server/services/accounts";
import { getAppSettings } from "@/server/settings";
import { todayISO } from "@/lib/dates";
import { getLegacyLabelCounts, toAccountBalanceView } from "./queries";

export const metadata: Metadata = { title: "Accounts · Finance" };

export default async function FinanceAccountsPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const [balanceRows, legacyLabels] = await Promise.all([
    getAccountBalances({ includeArchived: true }),
    getLegacyLabelCounts(),
  ]);
  const views = balanceRows.map(toAccountBalanceView);
  const active = views.filter((row) => !row.account.archived);
  const archived = views.filter((row) => row.account.archived);
  const totals = summarizeAccountBalances(views);

  return (
    <Page>
      <PageHeader icon={Landmark} title="Accounts" description="Where your money sits." />
      <FinanceNav />

      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4">
        <div data-stat="in-accounts">
          <StatTile
            label="In accounts"
            value={<ResponsiveMoney paise={totals.inAccountsPaise} />}
            hint="Positive balances"
          />
        </div>
        <div data-stat="held-for-others">
          <StatTile
            label="Held for others"
            value={<ResponsiveMoney paise={totals.heldForOthersPaise} />}
            hint="Not part of yours"
          />
        </div>
        <div data-stat="card-dues">
          <StatTile
            label="Card dues"
            value={<ResponsiveMoney paise={totals.cardDuesPaise} />}
            hint="Owed on cards"
          />
        </div>
        <div data-stat="yours">
          <StatTile
            label="Yours"
            value={<ResponsiveMoney paise={totals.yoursPaise} />}
            hint="After dues and others"
          />
        </div>
      </div>

      <AccountsList
        active={active}
        archived={archived}
        legacyLabels={legacyLabels}
        today={today}
      />
    </Page>
  );
}
