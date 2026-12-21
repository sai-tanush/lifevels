import type { Metadata } from "next";
import { Tag } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { CategoriesManager } from "@/components/finance/categories-manager";
import { listCategories } from "@/server/services/finance";
import { listCategorizeRules } from "@/server/services/ingest/rules";

export const metadata: Metadata = { title: "Categories · Finance" };

export default async function FinanceCategoriesPage() {
  const [rows, ruleRows] = await Promise.all([listCategories(), listCategorizeRules()]);
  const categories = rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));
  const rules = ruleRows.map((row) => ({
    id: row.id,
    pattern: row.pattern,
    match: row.match,
    categoryId: row.categoryId,
    priority: row.priority,
  }));

  return (
    <Page>
      <PageHeader
        icon={Tag}
        title="Categories"
        description="Categories for income and expense."
      />
      <FinanceNav />
      <CategoriesManager categories={categories} rules={rules} />
    </Page>
  );
}
