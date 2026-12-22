import type { Metadata } from "next";
import { TrendingUp } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { EmptyState } from "@/components/lifeos/empty-state";
import { FinanceNav } from "@/components/finance/finance-nav";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { AddInvestmentSheet } from "@/components/finance/investments/add-investment-sheet";
import { AllocationChart } from "@/components/finance/investments/allocation-chart";
import { HoldingsList } from "@/components/finance/investments/holdings-list";
import { customTypesFromHoldings } from "@/components/finance/investments/investment-utils";
import type { HoldingItem, HoldingTypeTotal } from "@/components/finance/investments/types";
import { getPortfolio, type HoldingSummary } from "@/server/services/investments";
import { getAppSettings } from "@/server/settings";
import { todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { investmentTypeLabel } from "@/lib/investments";

export const metadata: Metadata = { title: "Investments · Finance" };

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

export default async function FinanceInvestmentsPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const [portfolio, allPortfolio] = await Promise.all([
    getPortfolio(),
    getPortfolio({ includeArchived: true }),
  ]);

  const active = portfolio.holdings.map(toHoldingItem);
  const archived = allPortfolio.holdings
    .filter((summary) => summary.holding.archived)
    .map(toHoldingItem);
  const customTypes = customTypesFromHoldings(
    allPortfolio.holdings.map((summary) => summary.holding),
  );
  const byType: HoldingTypeTotal[] = portfolio.byType.map((row) => ({
    type: row.type,
    label: investmentTypeLabel(row.type),
    valuePaise: row.valuePaise,
    investedPaise: row.investedPaise,
    count: row.count,
  }));

  const isEmpty = active.length === 0 && archived.length === 0;
  const gainTone =
    portfolio.gainPaise > 0
      ? "text-success"
      : portfolio.gainPaise < 0
        ? "text-danger"
        : "text-text";
  const gainPctText =
    portfolio.gainPct == null
      ? "—"
      : portfolio.gainPct === 0
        ? "0%"
        : `${portfolio.gainPct > 0 ? "+" : ""}${formatPercent(portfolio.gainPct)}`;

  return (
    <Page className="@container">
      <PageHeader
        icon={TrendingUp}
        title="Investments"
        description="Everything you own and what it's worth."
        actions={isEmpty ? undefined : <AddInvestmentSheet customTypes={customTypes} />}
      />
      <FinanceNav />

      {isEmpty ? (
        <EmptyState
          icon={TrendingUp}
          title="No investments yet."
          description="Add a fund, stock or deposit to track its value."
          action={<AddInvestmentSheet customTypes={customTypes} variant="outline" />}
        />
      ) : (
        <>
          <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4">
            <StatTile
              label="Current value"
              value={<ResponsiveMoney paise={portfolio.valuePaise} />}
              hint={`Across ${active.length} ${active.length === 1 ? "holding" : "holdings"}`}
            />
            <StatTile
              label="Invested"
              value={<ResponsiveMoney paise={portfolio.investedPaise} />}
              hint="Net contributions"
            />
            <StatTile
              label="Gain / loss"
              value={
                <span className={gainTone}>
                  {formatINR(portfolio.gainPaise, { signed: true })}
                </span>
              }
              delta={gainPctText}
              deltaTone={
                portfolio.gainPaise > 0
                  ? "positive"
                  : portfolio.gainPaise < 0
                    ? "negative"
                    : "muted"
              }
            />
            <StatTile
              label="Holdings"
              value={String(active.length)}
              hint={archived.length > 0 ? `${archived.length} archived` : "Active"}
            />
          </div>

          {byType.length > 0 ? (
            <Section title="Allocation" description="Split by investment type.">
              <AllocationChart data={byType} />
            </Section>
          ) : null}

          <Section title="Holdings" description="Grouped by type.">
            {active.length === 0 ? (
              <EmptyState title="No active investments." />
            ) : (
              <HoldingsList items={active} today={today} />
            )}
          </Section>

          {archived.length > 0 ? (
            <details className="border-t border-border pt-5">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text lg:min-h-8">
                Archived ({archived.length})
              </summary>
              <div className="pt-4">
                <HoldingsList items={archived} today={today} showStaleHint={false} />
              </div>
            </details>
          ) : null}
        </>
      )}
    </Page>
  );
}
