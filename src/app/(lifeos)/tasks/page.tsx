import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
  return (
    <ModulePlaceholder
      icon={ListChecks}
      title="Tasks"
      description="Everything to do, grouped by Today, Upcoming and Backlog, linked to goals and areas."
      emptyLine="No tasks yet."
    />
  );
}
