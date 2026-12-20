import type { Metadata } from "next";
import { Tag } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { CategoriesManager } from "@/components/finance/categories-manager";
import { listCategories } from "@/server/services/finance";

export const metadata: Metadata = { title: "Categories · Finance" };

export default async function FinanceCategoriesPage() {
  const rows = await listCategories();
  const categories = rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));

  return (
    <Page>
      <PageHeader
        icon={Tag}
        title="Categories"
        description="Income and expense categories, each with an icon and color used across charts."
      />
      <FinanceNav />
      <CategoriesManager categories={categories} />
    </Page>
  );
}
