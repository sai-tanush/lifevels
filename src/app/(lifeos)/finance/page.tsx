import type { Metadata } from "next";
import { Wallet } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Finance" };

export default function FinancePage() {
  return (
    <ModulePlaceholder
      icon={Wallet}
      title="Finance"
      description="Income, expenses, budgets and savings goals in rupees."
      emptyLine="No transactions yet."
    />
  );
}
