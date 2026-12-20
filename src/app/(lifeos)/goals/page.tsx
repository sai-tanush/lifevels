import type { Metadata } from "next";
import { Target } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Goals" };

export default function GoalsPage() {
  return (
    <ModulePlaceholder
      icon={Target}
      title="Goals"
      description="Year, quarter, month and week goals by life area, rolling up progress from tasks and metrics."
      emptyLine="No goals yet."
    />
  );
}
