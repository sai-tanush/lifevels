import type { LucideIcon } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";

export function AdminPlaceholder({
  title,
  description,
  icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <Page width="dashboard">
      <PageHeader icon={icon} title={title} description={description} />
      <div className="max-w-[640px] rounded-lg border border-border bg-bg-subtle px-4 py-4">
        <p className="text-[13px] font-medium text-text">Coming in a later phase</p>
        <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
          This view is not built yet. When it arrives it will show metadata only and never
          read your personal content.
        </p>
      </div>
    </Page>
  );
}
