import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Learning" };

export default function LearningPage() {
  return (
    <ModulePlaceholder
      icon={BookOpen}
      title="Learning"
      description="Courses, books, topics and projects with study sessions and hours per field."
      emptyLine="No learning items yet."
    />
  );
}
