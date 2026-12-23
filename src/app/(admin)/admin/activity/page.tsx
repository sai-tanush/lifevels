import type { Metadata } from "next";
import { Activity } from "lucide-react";
import { AdminPlaceholder } from "@/components/admin/admin-placeholder";

export const metadata: Metadata = { title: "Activity" };

export default function AdminActivityPage() {
  return (
    <AdminPlaceholder
      icon={Activity}
      title="Activity"
      description="Daily and weekly usage by area."
    />
  );
}
