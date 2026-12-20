import type { Metadata } from "next";
import { BarChart3 } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage() {
  return (
    <ModulePlaceholder
      icon={BarChart3}
      title="Analytics"
      description="One page for the whole year: goals, habits, money, body, learning and gym progress."
      emptyLine="No charts yet."
      wide
    />
  );
}
