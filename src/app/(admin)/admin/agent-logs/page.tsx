import type { Metadata } from "next";
import { Bot } from "lucide-react";
import { AdminPlaceholder } from "@/components/admin/admin-placeholder";

export const metadata: Metadata = { title: "Agent logs" };

export default function AdminAgentLogsPage() {
  return (
    <AdminPlaceholder
      icon={Bot}
      title="Agent logs"
      description="Agent runs, models, latency and tool names."
    />
  );
}
