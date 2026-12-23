import type { Metadata } from "next";
import { Server } from "lucide-react";
import { AdminPlaceholder } from "@/components/admin/admin-placeholder";

export const metadata: Metadata = { title: "System" };

export default function AdminSystemPage() {
  return (
    <AdminPlaceholder
      icon={Server}
      title="System"
      description="Jobs, backups, disk and system controls."
    />
  );
}
