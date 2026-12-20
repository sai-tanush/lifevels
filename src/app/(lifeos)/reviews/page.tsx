import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Reviews" };

export default function ReviewsPage() {
  return (
    <ModulePlaceholder
      icon={NotebookPen}
      title="Reviews"
      description="Weekly, monthly, quarterly and yearly reviews with auto-filled stats."
      emptyLine="No reviews yet."
    />
  );
}
