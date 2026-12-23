import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { AdminPlaceholder } from "@/components/admin/admin-placeholder";

export const metadata: Metadata = { title: "Errors" };

export default function AdminErrorsPage() {
  return (
    <AdminPlaceholder
      icon={AlertTriangle}
      title="Errors"
      description="Grouped app errors with redacted messages."
    />
  );
}
