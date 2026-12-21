import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, TrendingUp } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { HoldingDetail } from "@/components/finance/investments/holding-detail";
import {
  buildHoldingTimeline,
  customTypesFromHoldings,
} from "@/components/finance/investments/investment-utils";
import type {
  AccountOption,
  HoldingItem,
  HoldingTransferItem,
  PocketOption,
  ValuationItem,
} from "@/components/finance/investments/types";
import { listAccounts, listPockets, listTransfers } from "@/server/services/accounts";
import {
  getHolding,
  getPortfolio,
  listValuations,
  type HoldingSummary,
} from "@/server/services/investments";
import { getAppSettings } from "@/server/settings";
import { todayISO } from "@/lib/dates";
import { investmentTypeLabel } from "@/lib/investments";

export const metadata: Metadata = { title: "Investment · Finance" };

function toHoldingItem(summary: HoldingSummary): HoldingItem {
  return {
    id: summary.holding.id,
    name: summary.holding.name,
    type: summary.holding.type,
    platform: summary.holding.platform,
    startDate: summary.holding.startDate,
    note: summary.holding.note,
    archived: summary.holding.archived,
    investedPaise: summary.investedPaise,
    valuePaise: summary.valuePaise,
    gainPaise: summary.gainPaise,
    gainPct: summary.gainPct,
    lastValuationDate: summary.lastValuation?.date ?? null,
  };
}

export default async function InvestmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);

  const holdingRow = await getHolding(id);
  if (!holdingRow) notFound();

  const [portfolio, valuationRows, transferRows, accountRows, pocketRows] = await Promise.all([
    getPortfolio({ includeArchived: true }),
    listValuations(id),
    listTransfers({ holdingId: id, limit: 500 }),
    listAccounts({ includeArchived: true }),
    listPockets({ includeArchived: true }),
  ]);

  const summary = portfolio.holdings.find((row) => row.holding.id === id);
  if (!summary) notFound();

  const accountNames = new Map(accountRows.map((row) => [row.id, row.name]));
  const pocketNames = new Map(pocketRows.map((row) => [row.id, row.name]));

  const valuations: ValuationItem[] = valuationRows.map((row) => ({
    id: row.id,
    date: row.date,
    valuePaise: row.valuePaise,
    note: row.note,
  }));

  const transfers: HoldingTransferItem[] = transferRows.map((row) => ({
    id: row.id,
    date: row.date,
    amountPaise: row.amountPaise,
    fromAccountId: row.fromAccountId,
    fromAccountName: row.fromAccountId ? (accountNames.get(row.fromAccountId) ?? null) : null,
    fromPocketId: row.fromPocketId,
    fromPocketName: row.fromPocketId ? (pocketNames.get(row.fromPocketId) ?? null) : null,
    fromHoldingId: row.fromHoldingId,
    toAccountId: row.toAccountId,
    toAccountName: row.toAccountId ? (accountNames.get(row.toAccountId) ?? null) : null,
    toPocketId: row.toPocketId,
    toPocketName: row.toPocketId ? (pocketNames.get(row.toPocketId) ?? null) : null,
    toHoldingId: row.toHoldingId,
    note: row.note,
    recurringId: row.recurringId,
  }));

  const accounts: AccountOption[] = accountRows
    .filter((row) => !row.archived)
    .map((row) => ({ id: row.id, name: row.name, type: row.type }));
  const pockets: PocketOption[] = pocketRows
    .filter((row) => !row.archived)
    .map((row) => ({
      id: row.id,
      accountId: row.accountId,
      name: row.name,
      ownership: row.ownership,
    }));

  const flows = transferRows.flatMap((row) => {
    const list: { date: string; deltaPaise: number }[] = [];
    if (row.toHoldingId === id) list.push({ date: row.date, deltaPaise: row.amountPaise });
    if (row.fromHoldingId === id) list.push({ date: row.date, deltaPaise: -row.amountPaise });
    return list;
  });
  const timeline = buildHoldingTimeline(
    flows,
    valuationRows.map((row) => ({ date: row.date, valuePaise: row.valuePaise })),
    today,
  );
  const customTypes = customTypesFromHoldings(portfolio.holdings.map((row) => row.holding));

  const description =
    [investmentTypeLabel(holdingRow.type), holdingRow.platform].filter(Boolean).join(" · ") ||
    "Investment";

  return (
    <Page className="@container">
      <Link
        href="/finance/investments"
        className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:text-text md:min-h-8"
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        Investments
      </Link>
      <PageHeader icon={TrendingUp} title={holdingRow.name} description={description} />
      <FinanceNav />
      <HoldingDetail
        holding={toHoldingItem(summary)}
        valuations={valuations}
        transfers={transfers}
        accounts={accounts}
        pockets={pockets}
        customTypes={customTypes}
        today={today}
        timeline={timeline}
      />
    </Page>
  );
}
