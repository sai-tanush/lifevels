import type { Metadata } from "next";
import { Upload } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { ImportWizard } from "@/components/finance/import-wizard";
import type { CategoryOption } from "@/components/finance/types";
import { listCategories } from "@/server/services/finance";

export const metadata: Metadata = { title: "Import · Finance" };

export default async function FinanceImportPage() {
  const categoryRows = await listCategories();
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
        description="Upload a bank statement CSV, map the columns, preview rows with guessed categories, then import."
      />
      <FinanceNav />
      <ImportWizard categories={categories} />
    </Page>
  );
}
