import type { Metadata } from "next";
import { Users } from "lucide-react";
import { AdminPlaceholder } from "@/components/admin/admin-placeholder";

export const metadata: Metadata = { title: "Users" };

export default function AdminUsersPage() {
  return (
    <AdminPlaceholder
      icon={Users}
      title="Users"
      description="Accounts, status and access controls."
    />
  );
}
