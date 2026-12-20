import type { Metadata } from "next";
import { Sun } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  return (
    <ModulePlaceholder
      icon={Sun}
      title="Today"
      description="One page per day: top three priorities, tasks, habits, wins and a short journal."
      emptyLine="No daily page yet. Nothing planned for today."
    />
  );
}
