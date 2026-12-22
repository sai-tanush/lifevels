import type { Metadata } from "next";
import Link from "next/link";
import { Upload } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { ImportWizard } from "@/components/finance/import-wizard";
import { BankImport } from "@/components/finance/import/bank-import";
import { CasImport } from "@/components/finance/import/cas-import";
import type { CategoryOption } from "@/components/finance/types";
import { listCategories } from "@/server/services/finance";
import { listAccounts } from "@/server/services/accounts";
import { isNavRefreshEnabled } from "@/server/services/cas/nav";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Import · Finance" };

function ImportTabs({ active }: { active: "csv" | "bank" | "cas" }) {
  const tabs = [
    { key: "bank" as const, href: "/finance/import?tab=bank", label: "Bank statement PDF" },
    { key: "csv" as const, href: "/finance/import", label: "Bank CSV" },
    { key: "cas" as const, href: "/finance/import?tab=cas", label: "Mutual fund statement" },
  ];
  return (
    <nav
      aria-label="Import type"
      className="mb-8 flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-bg-subtle p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={active === tab.key ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors duration-150 ease-out lg:min-h-9",
            active === tab.key
              ? "bg-bg text-text shadow-sm ring-1 ring-border"
              : "text-text-muted hover:text-text",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

async function loadImportOptions() {
  const [categoryRows, accountRows] = await Promise.all([listCategories(), listAccounts()]);
  const categories: CategoryOption[] = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));
  const accounts = accountRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    last4: row.last4,
  }));
  return { categories, accounts };
}

export default async function FinanceImportPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const active = params.tab === "cas" ? "cas" : params.tab === "bank" ? "bank" : "csv";

  if (active === "cas") {
    const navRefreshEnabled = await isNavRefreshEnabled();
    return (
      <Page>
        <PageHeader
          icon={Upload}
          title="Import"
          description="Bring in bank statements, CSVs and fund statements."
        />
        <FinanceNav />
        <ImportTabs active="cas" />
        <CasImport navRefreshEnabled={navRefreshEnabled} />
      </Page>
    );
  }

  const { categories, accounts } = await loadImportOptions();

  if (active === "bank") {
    return (
      <Page>
        <PageHeader
          icon={Upload}
          title="Import"
          description="Bring in bank statements, CSVs and fund statements."
        />
        <FinanceNav />
        <ImportTabs active="bank" />
        <BankImport categories={categories} accounts={accounts} />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        icon={Upload}
        title="Import"
        description="Bring in bank statements, CSVs and fund statements."
      />
      <FinanceNav />
      <ImportTabs active="csv" />
      <ImportWizard categories={categories} accounts={accounts} />
    </Page>
  );
}
