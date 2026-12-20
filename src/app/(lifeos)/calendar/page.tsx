import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return (
    <ModulePlaceholder
      icon={CalendarDays}
      title="Calendar"
      description="The full year as a 365-day grid. Click any day to open its daily page."
      emptyLine="No calendar yet."
    />
  );
}
