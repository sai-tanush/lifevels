import type { Metadata } from "next";
import { Activity } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Hobbies" };

export default function HobbiesPage() {
  return (
    <ModulePlaceholder
      icon={Activity}
      title="Hobbies"
      description="Badminton, reading, meditation and any other tracker, with streaks and a year heatmap."
      emptyLine="No tracker entries yet."
    />
  );
}
