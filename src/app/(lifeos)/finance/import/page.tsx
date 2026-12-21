import type { Metadata } from "next";
import { Upload } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { ImportWizard } from "@/components/finance/import-wizard";
import type { CategoryOption } from "@/components/finance/types";
import { listCategories } from "@/server/services/finance";
import { listAccounts } from "@/server/services/accounts";

export const metadata: Metadata = { title: "Import · Finance" };

export default async function FinanceImportPage() {
  const [categoryRows, accountRows] = await Promise.all([listCategories(), listAccounts()]);
  const categories: CategoryOption[] = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));

  return (
    <Page>
      <PageHeader
        icon={Upload}
        title="Import CSV"
        description="Import a bank statement CSV."
      />
      <FinanceNav />
      <ImportWizard
        categories={categories}
        accounts={accountRows.map((row) => ({ id: row.id, name: row.name }))}
      />
    </Page>
  );
}
